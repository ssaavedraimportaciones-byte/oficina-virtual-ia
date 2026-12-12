'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { SalesSettings } from '@/lib/types'

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-amber-500' : 'bg-gray-700'}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-6' : 'left-1'}`} />
    </button>
  )
}

function Block({
  icon,
  title,
  desc,
  checked,
  onToggle,
  children,
}: {
  icon: string
  title: string
  desc: string
  checked: boolean
  onToggle: (v: boolean) => void
  children?: React.ReactNode
}) {
  return (
    <div className={`rounded-lg border p-4 ${checked ? 'border-amber-500/40 bg-amber-500/[0.04]' : 'border-gray-800'}`}>
      <div className="flex items-start gap-3">
        <span className="text-xl" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-white">{title}</p>
          <p className="mt-0.5 text-sm text-gray-400">{desc}</p>
        </div>
        <Toggle checked={checked} onChange={onToggle} label={title} />
      </div>
      {checked && children && <div className="mt-4 flex flex-col gap-3 pl-0 sm:pl-9">{children}</div>}
    </div>
  )
}

const PREORDER_OPTIONS = [0, 15, 30, 45, 60, 90, 120, 180, 240]
const CUTOFF_OPTIONS = [0, 10, 15, 20, 30, 45, 60, 90]

function minutesLabel(m: number): string {
  if (m < 60) return `${m} minutos`
  const h = m / 60
  return Number.isInteger(h) ? `${h} ${h === 1 ? 'hora' : 'horas'}` : `${Math.floor(h)} h ${m % 60} min`
}

/** Cobro antes de preparar, horario de pedidos, ticket de cocina y avisos de inventario: todo activable por separado. */
export default function SalesSettingsPanel({
  businessId,
  initial,
  onSaved,
  food = false,
}: {
  businessId: string
  initial: SalesSettings
  onSaved: (s: SalesSettings) => void
  /** Local de comida: ve el horario para recibir pedidos. */
  food?: boolean
}) {
  const [s, setS] = useState(initial)
  const [mpToken, setMpToken] = useState('')
  const [khipuKey, setKhipuKey] = useState('')
  const [khipuSecret, setKhipuSecret] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function save(patch: Record<string, unknown>) {
    setSaving(true)
    setMsg(null)
    const res = await fetch(`/api/businesses/${businessId}/ventas`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) {
      setMsg({ ok: false, text: data.error ?? 'No se pudo guardar.' })
      return false
    }
    setS(data.settings)
    onSaved(data.settings)
    setMsg({ ok: true, text: 'Guardado.' })
    return true
  }

  return (
    <section className="mt-6 rounded-lg border border-gray-800 p-6">
      <h2 className="font-medium text-white">{food ? 'Cobros, horario de pedidos, cocina e inventario' : 'Cobros e inventario'}</h2>
      <p className="mt-1 text-sm text-gray-400">Activa solo lo que te sirva. Puedes apagarlo cuando quieras.</p>

      <div className="mt-4 flex flex-col gap-3">
        <Block
          icon="💳"
          title="Cobrar antes de preparar"
          desc="El agente da las formas de pago al tomar el pedido. Recién pagado entra a cocina; si no pagan a tiempo, se anula solo y el stock vuelve."
          checked={s.paymentsEnabled}
          onToggle={(v) => save({ paymentsEnabled: v, transferInfo: s.transferInfo })}
        >
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Datos para transferir
            <textarea
              value={s.transferInfo}
              onChange={(e) => setS({ ...s, transferInfo: e.target.value })}
              rows={4}
              placeholder={'Banco Estado · Cuenta RUT 12.345.678-9\nNombre: Completos Don Tito SpA\nMail: pagos@donito.cl'}
              className="input"
            />
            <span className="text-xs text-gray-500">
              El agente los copia tal cual. Cuando el cliente avise que transfirió, te llega un correo y confirmas con «Pago recibido».
            </span>
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
            Plazo para pagar
            <input
              type="number"
              min={5}
              max={240}
              value={s.holdMinutes}
              onChange={(e) => setS({ ...s, holdMinutes: Number(e.target.value) })}
              className="input" style={{ width: '5.5rem' }}
            />
            minutos
          </label>
          <div className="rounded-md border border-gray-800 p-3">
            <p className="text-sm font-medium text-gray-200">
              🏦 Khipu {s.khipuConnected && <span className="ml-1 text-xs text-emerald-400">✓ conectado</span>}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Lo más cómodo para ti: el cliente transfiere desde su propio banco por un link y el pago se confirma solo. Nadie
              revisa comprobantes. La plata llega a tu cuenta, como cualquier transferencia; Khipu cobra su comisión aparte.
            </p>
            {s.khipuConnected ? (
              <button type="button" onClick={() => save({ khipuApiKey: null })} className="mt-2 text-xs text-gray-400 hover:text-danger">
                Desconectar Khipu
              </button>
            ) : (
              <>
                <details className="mt-3 rounded-md border border-gray-800 bg-gray-900/40 p-3 text-xs text-gray-400">
                  <summary className="cursor-pointer select-none font-medium text-gray-200">
                    ¿Dónde consigo la clave? (abrir pasos)
                  </summary>
                  <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-4">
                    <li>
                      Crea tu cuenta en{' '}
                      <a href="https://khipu.com/user/register" target="_blank" rel="noreferrer" className="text-amber-400 hover:underline">
                        khipu.com ↗
                      </a>{' '}
                      y asocia la cuenta bancaria de tu negocio (Khipu te pide una transferencia chica para comprobar que es tuya;
                      te la devuelven al día hábil siguiente).
                    </li>
                    <li>En tu cuenta, entra a «Cuentas de cobro» → «Opciones de la cuenta» → «Para integrar Khipu a tu sitio web».</li>
                    <li>
                      En «API Keys» toca «Nueva API Key» y copia el valor: se muestra una sola vez. Pégalo abajo en{' '}
                      <strong className="text-gray-300">Clave de API</strong>.
                    </li>
                    <li>
                      En esa misma sección está el <strong className="text-gray-300">secreto del comercio</strong>: cópialo y pégalo
                      abajo. Sirve para comprobar que los avisos de pago vienen de verdad de Khipu.
                    </li>
                    <li>
                      Si la cuenta está a nombre de una persona y no de una empresa, Khipu limita cada cobro a $50.000. Para subirlo,
                      escríbeles a soporte@khipu.com.
                    </li>
                  </ol>
                </details>
                <div className="mt-2 flex flex-col gap-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={khipuKey}
                    onChange={(e) => setKhipuKey(e.target.value)}
                    placeholder="Clave de API"
                    className="input"
                  />
                  <input
                    type="password"
                    autoComplete="off"
                    value={khipuSecret}
                    onChange={(e) => setKhipuSecret(e.target.value)}
                    placeholder="Secreto del comercio"
                    className="input"
                  />
                  <button
                    type="button"
                    disabled={saving || khipuKey.trim().length < 10 || khipuSecret.trim().length < 10}
                    onClick={async () => {
                      if (await save({ khipuApiKey: khipuKey.trim(), khipuSecret: khipuSecret.trim() })) {
                        setKhipuKey('')
                        setKhipuSecret('')
                      }
                    }}
                    className="self-start rounded-md border border-gray-700 px-4 py-2 text-sm text-gray-200 hover:border-amber-500 disabled:opacity-50"
                  >
                    Conectar
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="rounded-md border border-gray-800 p-3">
            <p className="text-sm font-medium text-gray-200">
              💳 Mercado Pago {s.mercadoPagoConnected && <span className="ml-1 text-xs text-emerald-400">✓ conectado</span>}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Opcional: el agente manda un link para pagar con tarjeta o billetera, y el pago se confirma solo, sin que revises nada.
              Cada local cobra en su propia cuenta de Mercado Pago (ZeroVisto nunca toca la plata); Mercado Pago cobra su comisión aparte.
            </p>
            {s.mercadoPagoConnected ? (
              <button type="button" onClick={() => save({ mercadoPagoToken: null })} className="mt-2 text-xs text-gray-400 hover:text-danger">
                Desconectar Mercado Pago
              </button>
            ) : (
              <>
                <details className="mt-3 rounded-md border border-gray-800 bg-gray-900/40 p-3 text-xs text-gray-400">
                  <summary className="cursor-pointer select-none font-medium text-gray-200">
                    ¿Dónde consigo el access token? (abrir pasos)
                  </summary>
                  <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-4">
                    <li>
                      ¿Todavía no tienes cuenta de Mercado Pago a nombre de tu negocio? Primero créala (elige &ldquo;cuenta de
                      empresa&rdquo; si te lo pregunta):{' '}
                      <a
                        href="https://www.mercadopago.cl/hub/registration/landing"
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-400 hover:underline"
                      >
                        Crear cuenta en Mercado Pago ↗
                      </a>
                    </li>
                    <li>
                      Entra a{' '}
                      <a
                        href="https://www.mercadopago.cl/developers/panel/app"
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-400 hover:underline"
                      >
                        mercadopago.cl/developers/panel/app ↗
                      </a>{' '}
                      (con la misma cuenta del negocio).
                    </li>
                    <li>
                      Si es la primera vez, te va a pedir crear una &ldquo;aplicación&rdquo;: dale cualquier nombre (por ejemplo, el
                      nombre de tu negocio) y, cuando te pregunte para qué la usarás, elige la opción de cobrar online / pagos con
                      checkout.
                    </li>
                    <li>Dentro de la aplicación, busca la pestaña o sección &ldquo;Credenciales de producción&rdquo;.</li>
                    <li>
                      Copia el <strong className="text-gray-300">Access Token</strong> de esa sección (empieza con{' '}
                      <code className="text-gray-300">APP_USR-</code>). <strong>No copies el &ldquo;Public Key&rdquo;</strong> ni las
                      credenciales de prueba (&ldquo;Credenciales de prueba&rdquo;, que empiezan con <code>TEST-</code>): con esas no se
                      cobra de verdad.
                    </li>
                    <li>Pégalo abajo y presiona &ldquo;Conectar&rdquo;.</li>
                  </ol>
                </details>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="password"
                    autoComplete="off"
                    value={mpToken}
                    onChange={(e) => setMpToken(e.target.value)}
                    placeholder="APP_USR-…"
                    className="input flex-1"
                  />
                  <button
                    type="button"
                    disabled={saving || mpToken.trim().length < 10}
                    onClick={async () => {
                      if (await save({ mercadoPagoToken: mpToken.trim() })) setMpToken('')
                    }}
                    className="rounded-md border border-gray-700 px-4 py-2 text-sm text-gray-200 hover:border-amber-500 disabled:opacity-50"
                  >
                    Conectar
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="rounded-md border border-gray-800 p-3">
            <p className="text-sm font-medium text-gray-200">🧾 Comprobantes</p>
            <p className="mt-1 text-xs text-gray-500">
              Cuando el cliente manda la foto del comprobante, el agente la lee y revisa que calcen el monto, la cuenta o RUT de
              destino, la fecha y el estado, y que el código de operación no se haya usado en otro pedido. Te llega el resultado y
              la imagen queda en el pedido.
            </p>
            <label className="mt-3 flex items-start gap-3 text-sm text-gray-300">
              <input
                type="checkbox"
                checked={s.autoConfirmReceipts}
                onChange={(e) => {
                  const v = e.target.checked
                  if (
                    v &&
                    !window.confirm(
                      'Con esto el pedido pasa a cocina solo si el comprobante calza en todo, sin que revises tu cuenta. Una imagen bien editada podría pasar. ¿Activar igual?',
                    )
                  )
                    return
                  save({ autoConfirmReceipts: v })
                }}
                className="mt-0.5 h-5 w-5 shrink-0 accent-amber-500"
              />
              <span>
                Confirmar el pago automáticamente cuando el comprobante calza en todo
                <span className="block text-xs text-amber-400/80">
                  Más rápido, pero con riesgo: una imagen editada podría pasar. Recomendado solo si confías en tus clientes.
                </span>
              </span>
            </label>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => save({ transferInfo: s.transferInfo, holdMinutes: s.holdMinutes })}
            className="w-fit rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
          >
            Guardar datos de pago
          </button>
        </Block>

        {(food || s.ordersOnlyInHours) && (
        <Block
          icon="🕕"
          title="Recibir pedidos solo en horario"
          desc="Para locales de comida. Apagado, el agente toma pedidos a cualquier hora. Encendido, solo en tu horario, y puedes recibirlos antes de abrir (ej.: un sushi que abre a las 13:00 recibe desde las 12:00 y prepara al abrir) o dejar de tomarlos antes de cerrar."
          checked={s.ordersOnlyInHours}
          onToggle={(v) => save({ ordersOnlyInHours: v })}
        >
          <label className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
            Empezar a recibir pedidos
            <select
              value={s.preorderMinutes}
              onChange={(e) => save({ preorderMinutes: Number(e.target.value) })}
              className="input"
              style={{ width: 'auto' }}
            >
              {PREORDER_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'al abrir' : `${minutesLabel(m)} antes de abrir`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
            Dejar de recibir pedidos
            <select
              value={s.orderCutoffMinutes}
              onChange={(e) => save({ orderCutoffMinutes: Number(e.target.value) })}
              className="input"
              style={{ width: 'auto' }}
            >
              {CUTOFF_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'al cerrar' : `${minutesLabel(m)} antes de cerrar`}
                </option>
              ))}
            </select>
          </label>
          <span className="text-xs text-gray-500">
            Los pedidos que llegan antes de abrir quedan anotados como «pedido anticipado» y el agente le dice al cliente a qué
            hora se empiezan a preparar. Fuera de horario igual responde dudas y muestra la carta, y le dice desde qué hora puede
            pedir. Usa el horario que tienes en{' '}
            <Link href={`/panel/${businessId}/agenda`} className="text-amber-300 hover:text-amber-200">
              Agenda y horas
            </Link>
            .
          </span>
        </Block>
        )}

        {(food || s.ingredientsEnabled) && (
          <Block
            icon="🥑"
            title="Inventario de materia prima y costos"
            desc="Carga tus ingredientes y la receta de cada producto: cada venta descuenta lo que usa, el agente deja de ofrecer lo que no alcanzas a preparar y ves cuánto te cuesta y cuánto ganas con cada producto."
            checked={s.ingredientsEnabled}
            onToggle={async (v) => {
              // El menú del panel se arma en el servidor: se recarga para que aparezca o se vaya.
              if (await save({ ingredientsEnabled: v })) window.location.reload()
            }}
          >
            <Link href={`/panel/${businessId}/inventario`} className="w-fit text-sm font-medium text-amber-300 hover:text-amber-200">
              Ir a Inventario y costos →
            </Link>
          </Block>
        )}

        {(food || s.kitchenEnabled) && (
        <Block
          icon="🧾"
          title="Ticket para la cocina"
          desc="Una pantalla de cocina que muestra e imprime el ticket de cada pedido apenas está pagado (o al tomarlo, si no cobras antes)."
          checked={s.kitchenEnabled}
          onToggle={(v) => save({ kitchenEnabled: v })}
        >
          <Link href={`/panel/${businessId}/cocina`} className="w-fit text-sm font-medium text-amber-300 hover:text-amber-200">
            Abrir la pantalla de cocina →
          </Link>
          <span className="text-xs text-gray-500">
            Ábrela en el computador o tablet conectado a la impresora (térmica de 80 mm o normal) y deja activada la impresión automática.
          </span>
        </Block>
        )}

        <Block
          icon="📦"
          title="Avisos de inventario"
          desc="Te avisamos por correo cuando un producto baja del mínimo o se agota. El agente ya no ofrece lo agotado."
          checked={s.stockAlertsEnabled}
          onToggle={(v) => save({ stockAlertsEnabled: v })}
        >
          <label className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
            Avisarme cuando queden
            <input
              type="number"
              min={0}
              value={s.stockAlertThreshold}
              onChange={(e) => setS({ ...s, stockAlertThreshold: Number(e.target.value) })}
              onBlur={() => save({ stockAlertThreshold: s.stockAlertThreshold })}
              className="input" style={{ width: '5.5rem' }}
            />
            unidades o menos
          </label>
          <span className="text-xs text-gray-500">Funciona con los productos que tienen stock cargado.</span>
        </Block>
      </div>

      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
    </section>
  )
}
