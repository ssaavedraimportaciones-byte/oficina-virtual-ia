'use client'

import { useState } from 'react'

export interface CalcTier {
  id: 'SIMPLE' | 'ESTANDAR' | 'AVANZADO'
  label: string
  title: string
  desc: string
  example: string
  fee: number
  /** Mensualidad de un local con este nivel. */
  monthly: number
}

export interface CalcPlan {
  id: 'INICIAL' | 'BASICO' | 'NEGOCIOS' | 'ILIMITADO'
  label: string
  monthly: number
  /** Locales que incluye; null = sin límite. */
  locales: number | null
  /** Respuestas al mes; null = sin límite. */
  replies: number | null
}

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`
const MAX_LOCALES = 10

/**
 * Calculadora de precios: dos preguntas y una sola cuenta. La mensualidad
 * depende de lo que hace el agente (nivel) y cada local adicional paga la
 * mitad; el plan (cupo de locales y respuestas) se deduce de los locales.
 */
export default function PreciosCalc({ tiers, plans, extraFee, waBase }: { tiers: CalcTier[]; plans: CalcPlan[]; extraFee: number; waBase: string }) {
  const [tierId, setTierId] = useState<CalcTier['id']>('ESTANDAR')
  const [locales, setLocales] = useState(1)

  const tier = tiers.find((t) => t.id === tierId) ?? tiers[0]
  // El Inicial no entra en la elección automática: es la opción para quien trabaja solo (ver abajo).
  const regular = plans.filter((p) => p.id !== 'INICIAL')
  const inicial = plans.find((p) => p.id === 'INICIAL')
  const plan = regular.find((p) => p.locales === null || p.locales >= locales) ?? regular[regular.length - 1]
  const extras = locales - 1
  const setup = tier.fee + extras * extraFee
  const extraMonthly = Math.round(tier.monthly / 2)
  const monthly = tier.monthly + extras * extraMonthly
  const many = locales >= MAX_LOCALES
  const localesText = many ? `${MAX_LOCALES} o más locales` : locales === 1 ? '1 local' : `${locales} locales`
  const repliesText =
    plan.replies === null ? 'respuestas sin límite' : `${plan.replies.toLocaleString('es-CL')} respuestas al mes (unas ${Math.round(plan.replies / 30).toLocaleString('es-CL')} al día)`
  const wa = `${waBase}?text=${encodeURIComponent(
    `Hola, quiero contratar ZeroVisto: ${tier.title.toLowerCase()}, ${localesText} (plan ${plan.label}). ¿Cómo seguimos?`,
  )}`

  return (
    <div className="zv-pc" data-reveal>
      <div className="zv-pc-ask" data-reveal-item>
        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">1</span> ¿Qué hará tu agente?
          </legend>
          <div className="zv-pc-opts">
            {tiers.map((t) => (
              <label key={t.id} className={`zv-pc-opt${t.id === tierId ? ' is-on' : ''}`}>
                <input type="radio" name="zv-tier" value={t.id} checked={t.id === tierId} onChange={() => setTierId(t.id)} />
                <span className="zv-pc-opt-title">{t.title}</span>
                <span className="zv-pc-opt-desc">{t.desc}</span>
                <span className="zv-pc-opt-ex">Ej.: {t.example}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="zv-pc-q">
          <legend>
            <span className="zv-pc-n">2</span> ¿Cuántos locales atiendes?
          </legend>
          <div className="zv-pc-step">
            <button type="button" aria-label="Un local menos" onClick={() => setLocales((n) => Math.max(1, n - 1))} disabled={locales <= 1}>
              −
            </button>
            <output aria-live="polite">{localesText}</output>
            <button type="button" aria-label="Un local más" onClick={() => setLocales((n) => Math.min(MAX_LOCALES, n + 1))} disabled={many}>
              +
            </button>
          </div>
          <p className="zv-pc-hint">Un local es cada dirección o marca con su propio WhatsApp.</p>
        </fieldset>
      </div>

      <div className="zv-pc-bill" data-reveal-item aria-live="polite">
        <p className="zv-setup-k">Tu cuenta</p>
        <div className="zv-pc-line">
          <p className="zv-pc-when">Al empezar, una sola vez</p>
          <p className="zv-pc-amount">
            {many ? 'desde ' : ''}
            {clp(setup)}
          </p>
          <p className="zv-pc-cuotas">
            Opción en cuotas: <strong>3 × {clp(Math.round(setup / 3))}</strong> con tarjeta de crédito
          </p>
          <p className="zv-pc-detail">
            Puesta en marcha de «{tier.title}»
            {extras > 0 ? ` (${clp(tier.fee)} + ${extras} ${extras === 1 ? 'local adicional' : 'locales adicionales'} × ${clp(extraFee)})` : ''}: conectamos tu
            WhatsApp, cargamos tu información y lo probamos contigo.
          </p>
        </div>
        <div className="zv-pc-line">
          <p className="zv-pc-when">Cada mes</p>
          <p className="zv-pc-amount">
            {many ? 'desde ' : ''}
            {clp(monthly)}
            <span>/mes</span>
          </p>
          <p className="zv-pc-detail">
            {tier.title}: {clp(tier.monthly)} el primer local
            {extras > 0 ? ` + ${extras} ${extras === 1 ? 'local adicional' : 'locales adicionales'} × ${clp(extraMonthly)} (la mitad)` : ''}. Plan{' '}
            {plan.label}: {repliesText}.
          </p>
          {locales === 1 && inicial && (
            <p className="zv-pc-detail">
              ¿Trabajas solo y te escriben poco? Plan {inicial.label}: <strong>{clp(inicial.monthly)}/mes</strong>
              {inicial.replies !== null ? ` con ${inicial.replies.toLocaleString('es-CL')} respuestas al mes` : ''}.
            </p>
          )}
        </div>
        <p className="zv-pc-iva">IVA incluido · puesta en marcha en cuotas · sin permanencia</p>
        <a href={wa} target="_blank" rel="noopener noreferrer" className="zv-btn" data-magnetic data-cursor="Contratar">
          Lo quiero <span aria-hidden="true">↗</span>
        </a>
      </div>
    </div>
  )
}
