'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Plantillas from './Plantillas'

interface Settings {
  followUpsEnabled: boolean
  followUpDelayMinutes: number
  followUpOffer: string
  appointmentRemindersEnabled: boolean
}

const DELAYS = [30, 60, 120, 180, 240, 360, 720]

function label(m: number): string {
  return m < 60 ? `${m} minutos` : `${m / 60} ${m === 60 ? 'hora' : 'horas'}`
}

function Toggle({ checked, onChange, label: l }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={l}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-amber-500' : 'bg-gray-700'}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-6' : 'left-1'}`} />
    </button>
  )
}

export default function SeguimientoPage() {
  const { businessId } = useParams<{ businessId: string }>()
  const [s, setS] = useState<Settings | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/businesses/${businessId}/seguimiento`)
      .then((r) => r.json())
      .then((d: { settings?: Settings }) => d.settings && setS(d.settings))
  }, [businessId])

  async function save(next: Settings) {
    setS(next)
    setSaving(true)
    setMsg(null)
    const res = await fetch(`/api/businesses/${businessId}/seguimiento`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    })
    setSaving(false)
    setMsg(res.ok ? 'Guardado ✓' : 'No se pudo guardar. Intenta de nuevo.')
  }

  if (!s) return <p className="p-6 text-gray-400">Cargando…</p>

  return (
    <div className="mx-auto max-w-2xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold text-white">Seguimiento automático</h1>
      <p className="mt-1 text-gray-400">
        El agente no solo contesta: retoma a quien preguntó y no cerró, recuerda los pedidos sin pagar y las horas
        agendadas. Escribe solo entre 9:00 y 21:30, una vez por conversación, y nunca insiste.
      </p>

      <div className={`mt-6 rounded-lg border p-4 ${s.followUpsEnabled ? 'border-amber-500/40 bg-amber-500/[0.04]' : 'border-gray-800'}`}>
        <div className="flex items-start gap-3">
          <span className="text-xl" aria-hidden="true">🎯</span>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-white">Retomar interesados y pedidos sin pagar</p>
            <p className="mt-0.5 text-sm text-gray-400">
              Si alguien preguntó precios o disponibilidad y no volvió, el agente le escribe una vez, sobre lo que
              preguntó. Si dejó un pedido esperando el pago (carrito abandonado), le recuerda con el link antes de que
              se libere.
            </p>
          </div>
          <Toggle checked={s.followUpsEnabled} onChange={(v) => save({ ...s, followUpsEnabled: v })} label="Retomar interesados" />
        </div>
        {s.followUpsEnabled && (
          <div className="mt-4 flex flex-col gap-4 sm:pl-9">
            <label className="flex flex-col gap-1 text-sm text-gray-300">
              Retomar después de
              <select
                value={s.followUpDelayMinutes}
                onChange={(e) => save({ ...s, followUpDelayMinutes: Number(e.target.value) })}
                className="rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-white"
              >
                {DELAYS.map((d) => (
                  <option key={d} value={d}>
                    {label(d)} sin respuesta
                  </option>
                ))}
              </select>
              <span className="text-xs text-gray-500">
                Comida: 30–60 min. Tiendas: 2–3 h. Servicios y citas: 3–6 h. WhatsApp permite escribir libremente
                hasta 24 h después del último mensaje del cliente.
              </span>
            </label>
            <label className="flex flex-col gap-1 text-sm text-gray-300">
              Incentivo que puede ofrecer (opcional)
              <input
                defaultValue={s.followUpOffer}
                maxLength={200}
                placeholder="Ej: 10% de descuento si compras hoy · despacho gratis sobre $30.000"
                onBlur={(e) => e.target.value !== s.followUpOffer && save({ ...s, followUpOffer: e.target.value })}
                className="rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-white"
              />
              <span className="text-xs text-gray-500">
                Vacío = el agente no ofrece descuentos. Nunca inventa uno que no esté acá.
              </span>
            </label>
          </div>
        )}
      </div>

      <div className={`mt-4 rounded-lg border p-4 ${s.appointmentRemindersEnabled ? 'border-amber-500/40 bg-amber-500/[0.04]' : 'border-gray-800'}`}>
        <div className="flex items-start gap-3">
          <span className="text-xl" aria-hidden="true">⏰</span>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-white">Recordar horas agendadas</p>
            <p className="mt-0.5 text-sm text-gray-400">
              Entre 24 y 2 horas antes, el agente le recuerda la hora al cliente y le pide confirmar o reagendar. Menos
              inasistencias, sin llamar a nadie.
            </p>
          </div>
          <Toggle
            checked={s.appointmentRemindersEnabled}
            onChange={(v) => save({ ...s, appointmentRemindersEnabled: v })}
            label="Recordar horas"
          />
        </div>
      </div>

      <Plantillas businessId={businessId} />

      <p className="mt-4 h-5 text-sm text-gray-400" aria-live="polite">
        {saving ? 'Guardando…' : msg}
      </p>
    </div>
  )
}
