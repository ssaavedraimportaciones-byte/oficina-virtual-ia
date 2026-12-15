import { COMPANY_SALES_WHATSAPP } from '@/lib/legal'
import {
  BUSINESS_LIMIT,
  OFFERED_PLANS,
  PLAN_LABEL,
  PLAN_MONTHLY_CLP,
  SETUP_FEE_BY_TIER,
  MONTHLY_BY_TIER,
  SETUP_FEE_EXTRA_CLP,
  SETUP_TIER_EXAMPLE,
  SETUP_TIER_LABEL,
  SETUP_TIER_ORDER,
} from '@/lib/plans'
import { monthlyLimit } from '@/lib/planLimits'
import PreciosCalc, { type CalcPlan, type CalcTier } from './PreciosCalc'

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`

/** Lo que hace el agente en cada nivel de puesta en marcha, dicho como lo diría el dueño. */
const TIER_COPY: Record<CalcTier['id'], { title: string; desc: string }> = {
  SIMPLE: { title: 'Atender y agendar', desc: 'Responde, agenda horas o toma pedidos.' },
  ESTANDAR: { title: 'Atender, vender y cobrar', desc: 'Además cobra por el chat y avisa cuando se acaba el stock.' },
  AVANZADO: { title: 'Restaurante completo', desc: 'Reservas de mesa en el plano del local, pedidos y cobros.' },
}

/**
 * Precios a la vista, como una sola cuenta: el visitante responde dos preguntas
 * (qué hará el agente, cuántos locales) y ve lo que paga al empezar y cada mes.
 * Antes eran dos filas de tres tarjetas con nombres distintos y se leían como
 * dos productos. Montos y cupos salen de lib/plans.ts y lib/planLimits.ts, los
 * mismos que cobra el sistema; los cupos se calculan aquí, en el servidor, para
 * respetar las variables de entorno.
 */
export default function Precios() {
  const tiers: CalcTier[] = SETUP_TIER_ORDER.map((id) => ({
    id,
    label: SETUP_TIER_LABEL[id],
    title: TIER_COPY[id].title,
    desc: TIER_COPY[id].desc,
    example: SETUP_TIER_EXAMPLE[id],
    fee: SETUP_FEE_BY_TIER[id],
    monthly: MONTHLY_BY_TIER[id],
  }))
  const plans: CalcPlan[] = OFFERED_PLANS.map((id) => ({
    id,
    label: PLAN_LABEL[id],
    monthly: PLAN_MONTHLY_CLP[id],
    locales: BUSINESS_LIMIT[id],
    replies: monthlyLimit(id),
  }))
  const waBase = `https://wa.me/${COMPANY_SALES_WHATSAPP.replace(/\D/g, '')}`

  return (
    <section id="precios" className="zv-sec zv-precios" data-section="precios" aria-labelledby="zv-precios-title">
      <div className="zv-col zv-col--wide">
        <header className="zv-head">
          <p className="zv-label">Precios</p>
          <h2 id="zv-precios-title" className="zv-h2">
            Tu precio, <em>en dos preguntas.</em>
          </h2>
          <p className="zv-intro">
            Un pago al empezar, por dejarlo todo funcionando, y una mensualidad. Los dos dependen de lo que hará tu
            agente; cada local adicional paga la mitad de la mensualidad. Elige y abajo ves la cuenta completa, sin
            letra chica. La puesta en marcha tiene la opción de pagarse en 3 cuotas.
          </p>
        </header>

        <PreciosCalc tiers={tiers} plans={plans} extraFee={SETUP_FEE_EXTRA_CLP} waBase={waBase} />

        {/* La tabla completa, para quien quiere ver todos los valores de una vez */}
        <details className="zv-pc-all" data-reveal>
          <summary>Ver todos los valores</summary>
          <div className="zv-pc-all-grid">
            <div>
              <p className="zv-setup-k">Al empezar, una sola vez · puesta en marcha</p>
              <ul>
                {tiers.map((t) => (
                  <li key={t.id}>
                    <span>{t.title}</span>
                    <strong>
                      {clp(t.fee)} <small>o 3 × {clp(Math.round(t.fee / 3))}</small>
                    </strong>
                  </li>
                ))}
                <li>
                  <span>Cada local adicional</span>
                  <strong>+ {clp(SETUP_FEE_EXTRA_CLP)}</strong>
                </li>
              </ul>
            </div>
            <div>
              <p className="zv-setup-k">Cada mes · por local</p>
              <ul>
                {tiers.map((t) => (
                  <li key={t.id}>
                    <span>{t.title}</span>
                    <strong>
                      {clp(t.monthly)}/mes <small>+ {clp(Math.round(t.monthly / 2))} cada local extra</small>
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </details>

        <div className="zv-price-notes zv-precios-notes" data-reveal>
          <p data-reveal-item>
            <strong>Sin permanencia:</strong> cancelas cuando quieras desde tu cuenta y sigues usándolo hasta el final del mes ya pagado.
          </p>
          <p data-reveal-item>
            <strong>En cuotas:</strong> la puesta en marcha se puede pagar en 3 cuotas con tarjeta de crédito, para que empezar no te desordene el mes.
          </p>
        </div>
      </div>
    </section>
  )
}
