'use client'

import { useMemo, useState } from 'react'

export interface SolicitarPlan {
  id: 'BASICO' | 'NEGOCIOS' | 'ILIMITADO'
  label: string
  monthly: number
  setup: number
  /** Agentes que incluye; null = sin límite. */
  agents: number | null
}

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`

const RUBROS = [
  { id: 'comida', label: 'Restaurante o comida', tasks: ['pedidos', 'dudas'] },
  { id: 'mesas', label: 'Restaurante con mesas', tasks: ['mesas', 'dudas'] },
  { id: 'belleza', label: 'Belleza: uñas, peluquería, spa', tasks: ['horas', 'dudas'] },
  { id: 'salud', label: 'Salud: consulta, dental, kine', tasks: ['horas', 'dudas'] },
  { id: 'taller', label: 'Taller o servicio técnico', tasks: ['horas', 'dudas'] },
  { id: 'tienda', label: 'Tienda o comercio', tasks: ['pedidos', 'cobros', 'dudas'] },
  { id: 'otro', label: 'Otro rubro', tasks: ['dudas'] },
] as const

const TASKS = [
  { id: 'dudas', label: 'Responder dudas', desc: 'Precios, horarios, dirección, cómo pagar.' },
  { id: 'horas', label: 'Agendar horas', desc: 'Mira tu agenda real y deja la hora tomada.' },
  { id: 'pedidos', label: 'Tomar pedidos', desc: 'Con tu carta, el total y retiro o despacho.' },
  { id: 'mesas', label: 'Reservar mesas', desc: 'En el plano de tu local.' },
  { id: 'cobros', label: 'Cobrar por el chat', desc: 'Transferencia, Khipu o Mercado Pago.' },
] as const

const NUMERO = [
  { id: 'chip', label: 'Un chip nuevo', desc: 'Lo más rápido: tu número de siempre queda igual.' },
  { id: 'mio', label: 'Mi número de siempre', desc: 'Se migra a la plataforma de Meta: ya no se usa en la app.' },
  { id: 'nose', label: 'No sé, aconséjenme', desc: 'Te explicamos las dos opciones.' },
] as const

const CUANDO = [
  { id: 'ya', label: 'Esta semana' },
  { id: 'mes', label: 'Este mes' },
  { id: 'viendo', label: 'Solo estoy viendo' },
] as const

type RubroId = (typeof RUBROS)[number]['id']
type TaskId = (typeof TASKS)[number]['id']

/**
 * «Solicita tu agente»: en vez de un botón que abre un WhatsApp en blanco (y
 * una conversación que parte de cero), el interesado responde lo que el equipo
 * igual le iba a preguntar —rubro, qué tiene que hacer, cuántos números, con
 * qué número parte y cuándo— y ve al tiro su plan, el precio y lo que sigue.
 * El resumen llega listo al WhatsApp de ventas. No guarda nada en el servidor.
 */
export default function Solicitar({ plans, waBase }: { plans: SolicitarPlan[]; waBase: string }) {
  const [rubro, setRubro] = useState<RubroId | null>(null)
  const [tasks, setTasks] = useState<TaskId[]>(['dudas'])
  const [agents, setAgents] = useState(1)
  const [numero, setNumero] = useState<(typeof NUMERO)[number]['id']>('chip')
  const [cuando, setCuando] = useState<(typeof CUANDO)[number]['id']>('ya')
  const [nombre, setNombre] = useState('')
  const [negocio, setNegocio] = useState('')

  const plan = plans.find((p) => p.agents === null || p.agents >= agents) ?? plans[plans.length - 1]
  const rubroLabel = RUBROS.find((r) => r.id === rubro)?.label
  const ready = Boolean(rubro && nombre.trim() && negocio.trim())

  const pickRubro = (id: RubroId) => {
    setRubro(id)
    setTasks([...(RUBROS.find((r) => r.id === id)?.tasks ?? ['dudas'])])
  }
  const toggleTask = (id: TaskId) =>
    setTasks((t) => (t.includes(id) ? (t.length > 1 ? t.filter((x) => x !== id) : t) : [...t, id]))

  const message = useMemo(() => {
    const lines = [
      `Hola, quiero solicitar mi agente ZeroVisto.`,
      `• Nombre: ${nombre.trim()}`,
      `• Negocio: ${negocio.trim()}${rubroLabel ? ` (${rubroLabel.toLowerCase()})` : ''}`,
      `• Que haga: ${tasks.map((t) => TASKS.find((x) => x.id === t)?.label.toLowerCase()).join(', ')}`,
      `• Agentes: ${agents >= 10 ? '10 o más' : agents} (plan ${plan.label}: ${clp(plan.monthly)}/mes + ${clp(plan.setup)} de puesta en marcha)`,
      `• Número: ${NUMERO.find((n) => n.id === numero)?.label.toLowerCase()}`,
      `• Quiero partir: ${CUANDO.find((c) => c.id === cuando)?.label.toLowerCase()}`,
    ]
    return lines.join('\n')
  }, [nombre, negocio, rubroLabel, tasks, agents, plan, numero, cuando])

  const wa = `${waBase}?text=${encodeURIComponent(message)}`

  return (
    <div className="zv-pc zv-sol" data-reveal>
      <div className="zv-pc-ask" data-reveal-item>
        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">1</span> ¿Qué tipo de negocio tienes?
          </legend>
          <div className="zv-sol-chips">
            {RUBROS.map((r) => (
              <button type="button" key={r.id} className={`zv-sol-chip${rubro === r.id ? ' is-on' : ''}`} aria-pressed={rubro === r.id} onClick={() => pickRubro(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">2</span> ¿Qué tiene que hacer tu agente?
          </legend>
          <div className="zv-pc-opts zv-sol-grid">
            {TASKS.map((t) => (
              <label key={t.id} className={`zv-pc-opt${tasks.includes(t.id) ? ' is-on' : ''}`}>
                <input type="checkbox" checked={tasks.includes(t.id)} onChange={() => toggleTask(t.id)} />
                <span className="zv-pc-opt-title">{t.label}</span>
                <span className="zv-pc-opt-desc">{t.desc}</span>
              </label>
            ))}
          </div>
          <p className="zv-pc-hint">Todas vienen en todos los planes: marca lo que necesitas hoy.</p>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">3</span> ¿Cuántos locales o números de WhatsApp?
          </legend>
          <div className="zv-pc-step">
            <button type="button" aria-label="Uno menos" onClick={() => setAgents((n) => Math.max(1, n - 1))} disabled={agents <= 1}>
              −
            </button>
            <output aria-live="polite">{agents >= 10 ? '10 o más' : agents === 1 ? '1 agente' : `${agents} agentes`}</output>
            <button type="button" aria-label="Uno más" onClick={() => setAgents((n) => Math.min(10, n + 1))} disabled={agents >= 10}>
              +
            </button>
          </div>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">4</span> ¿Con qué número va a atender?
          </legend>
          <div className="zv-pc-opts">
            {NUMERO.map((n) => (
              <label key={n.id} className={`zv-pc-opt${numero === n.id ? ' is-on' : ''}`}>
                <input type="radio" name="zv-sol-num" checked={numero === n.id} onChange={() => setNumero(n.id)} />
                <span className="zv-pc-opt-title">{n.label}</span>
                <span className="zv-pc-opt-desc">{n.desc}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">5</span> ¿Cuándo quieres partir?
          </legend>
          <div className="zv-sol-chips">
            {CUANDO.map((c) => (
              <button type="button" key={c.id} className={`zv-sol-chip${cuando === c.id ? ' is-on' : ''}`} aria-pressed={cuando === c.id} onClick={() => setCuando(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">6</span> ¿Cómo te llamas?
          </legend>
          <div className="zv-sol-fields">
            <label>
              <span>Tu nombre</span>
              <input type="text" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={60} placeholder="Ej.: Camila Rojas" />
            </label>
            <label>
              <span>Nombre de tu negocio</span>
              <input type="text" value={negocio} onChange={(e) => setNegocio(e.target.value)} autoComplete="organization" maxLength={80} placeholder="Ej.: Uñas Bella" />
            </label>
          </div>
        </fieldset>
      </div>

      <div className="zv-pc-bill zv-sol-bill" data-reveal-item aria-live="polite">
        <p className="zv-setup-k">Tu solicitud</p>
        <div className="zv-pc-line">
          <p className="zv-pc-when">Tu plan</p>
          <p className="zv-pc-amount">
            {plan.label}
            <span>
              {clp(plan.monthly)}/mes
            </span>
          </p>
          <p className="zv-pc-detail">
            Puesta en marcha {clp(plan.setup)}, o 3 × {clp(Math.round(plan.setup / 3))} con tarjeta. Sin permanencia.
          </p>
        </div>
        <div className="zv-pc-line">
          <p className="zv-pc-when">Lo que sigue</p>
          <ol className="zv-sol-next">
            <li>Te respondemos por WhatsApp y te dejamos probar el agente de tu rubro.</li>
            <li>
              {numero === 'mio'
                ? 'Te explicamos cómo migrar tu número (y qué pasa con tus chats antiguos).'
                : numero === 'chip'
                  ? 'Consigues el chip; nosotros lo conectamos y verificamos ante Meta.'
                  : 'Vemos juntos si te conviene chip nuevo o tu número de siempre.'}
            </li>
            <li>Cargamos tu {tasks.includes('pedidos') || tasks.includes('mesas') ? 'carta' : tasks.includes('horas') ? 'agenda y servicios' : 'información'} y lo probamos contigo antes de encenderlo.</li>
          </ol>
          <p className="zv-pc-detail">Lo normal es dejarlo atendiendo en pocos días; la verificación de Meta puede tardar hasta 5.</p>
        </div>
        {ready ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="zv-btn" data-magnetic data-cursor="Enviar">
            Enviar mi solicitud por WhatsApp <span aria-hidden="true">↗</span>
          </a>
        ) : (
          <p className="zv-sol-missing">
            {!rubro ? 'Elige tu tipo de negocio' : 'Escribe tu nombre y el de tu negocio'} para enviar la solicitud.
          </p>
        )}
        <p className="zv-pc-iva">
          ¿Prefieres hacerlo tú?{' '}
          <a href="/kit/ZeroVisto-Conecta-tu-WhatsApp.zip" download>
            Descarga la guía paso a paso
          </a>{' '}
          (gratis, para principiantes).
        </p>
      </div>
    </div>
  )
}
