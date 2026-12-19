'use client'

import { useState } from 'react'
import { META_FREE_REPLIES_PER_NUMBER, META_REPLY_CLP } from '@/lib/plans'

export interface CalcPlan {
  id: 'INICIAL' | 'BASICO' | 'NEGOCIOS' | 'ILIMITADO'
  label: string
  monthly: number
  /** Puesta en marcha del plan, un solo pago. */
  setup: number
  /** Agentes (locales o números de WhatsApp) que incluye; null = sin límite. */
  agents: number | null
  /** Respuestas al mes; null = sin límite. */
  replies: number | null
}

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`
const MAX_AGENTS = 10
const agentsLabel = (n: number | null) => (n === null ? '4 o más agentes' : n === 1 ? '1 agente' : `Hasta ${n} agentes`)

/**
 * Calculadora de precios: una sola pregunta. El precio sube con la cantidad de
 * agentes (locales o números de WhatsApp que se atienden); todas las funciones
 * vienen en todos los planes. La puesta en marcha es una por plan.
 */
export default function PreciosCalc({ plans, waBase }: { plans: CalcPlan[]; waBase: string }) {
  const [agents, setAgents] = useState(1)

  const regular = plans.filter((p) => p.id !== 'INICIAL')
  const plan = regular.find((p) => p.agents === null || p.agents >= agents) ?? regular[regular.length - 1]
  const many = agents >= MAX_AGENTS
  const agentsText = many ? `${MAX_AGENTS} o más agentes` : agents === 1 ? '1 agente' : `${agents} agentes`
  const repliesText =
    plan.replies === null
      ? 'respuestas sin límite'
      : `${plan.replies.toLocaleString('es-CL')} respuestas al mes (unas ${Math.round(plan.replies / 30).toLocaleString('es-CL')} al día)`
  const wa = `${waBase}?text=${encodeURIComponent(`Hola, quiero contratar ZeroVisto: plan ${plan.label}, ${agentsText}. ¿Cómo seguimos?`)}`

  return (
    <div className="zv-pc" data-reveal>
      <div className="zv-pc-ask" data-reveal-item>
        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">1</span> ¿Cuántos agentes necesitas?
          </legend>
          <div className="zv-pc-step">
            <button type="button" aria-label="Un agente menos" onClick={() => setAgents((n) => Math.max(1, n - 1))} disabled={agents <= 1}>
              −
            </button>
            <output aria-live="polite">{agentsText}</output>
            <button type="button" aria-label="Un agente más" onClick={() => setAgents((n) => Math.min(MAX_AGENTS, n + 1))} disabled={many}>
              +
            </button>
          </div>
          <p className="zv-pc-hint">
            Un agente atiende un local o un número de WhatsApp. Todos los planes traen todo: responde, agenda, toma
            pedidos, reserva mesas y cobra.
          </p>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">2</span> O elige tu plan
          </legend>
          <div className="zv-pc-opts">
            {regular.map((p) => (
              <label key={p.id} className={`zv-pc-opt${p.id === plan.id ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="zv-plan"
                  value={p.id}
                  checked={p.id === plan.id}
                  onChange={() => setAgents(p.agents === null ? 4 : p.agents)}
                />
                <span className="zv-pc-opt-title">
                  {p.label} · {clp(p.monthly)}/mes
                </span>
                <span className="zv-pc-opt-desc">{agentsLabel(p.agents)}</span>
                <span className="zv-pc-opt-ex">Puesta en marcha {clp(p.setup)} o 3 × {clp(Math.round(p.setup / 3))}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="zv-pc-bill" data-reveal-item aria-live="polite">
        <p className="zv-setup-k">Tu cuenta · plan {plan.label}</p>
        <div className="zv-pc-line">
          <p className="zv-pc-when">Al empezar, una sola vez</p>
          <p className="zv-pc-amount">{clp(plan.setup)}</p>
          <p className="zv-pc-cuotas">
            Opción en cuotas: <strong>3 × {clp(Math.round(plan.setup / 3))}</strong> con tarjeta de crédito
          </p>
          <p className="zv-pc-detail">
            Puesta en marcha del plan {plan.label}, un solo pago por todos sus agentes: conectamos tu WhatsApp, cargamos
            tu información y lo probamos contigo.
          </p>
        </div>
        <div className="zv-pc-line">
          <p className="zv-pc-when">Cada mes</p>
          <p className="zv-pc-amount">
            {clp(plan.monthly)}
            <span>/mes</span>
          </p>
          <p className="zv-pc-detail">
            Plan {plan.label}: {agentsLabel(plan.agents).toLowerCase()}, {repliesText}. Todas las funciones incluidas.
          </p>
          <p className="zv-pc-detail">
            Aparte, Meta: {META_FREE_REPLIES_PER_NUMBER.toLocaleString('es-CL')} respuestas gratis al mes por número; desde ahí unos $
            {META_REPLY_CLP.toLocaleString('es-CL')} cada una, directo en tu cuenta de Meta.
          </p>
        </div>
        <p className="zv-pc-iva">IVA incluido · puesta en marcha en cuotas · sin permanencia</p>
        <a href={wa} target="_blank" rel="noopener noreferrer" className="zv-btn" data-magnetic data-cursor="Contratar">
          Lo quiero <span aria-hidden="true">↗</span>
        </a>
      </div>
    </div>
  )
}
