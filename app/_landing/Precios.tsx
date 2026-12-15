import { COMPANY_SALES_WHATSAPP } from '@/lib/legal'
import { BUSINESS_LIMIT, OFFERED_PLANS, PLAN_LABEL, PLAN_MONTHLY_CLP, SETUP_FEE_BY_PLAN } from '@/lib/plans'
import { monthlyLimit } from '@/lib/planLimits'
import PreciosCalc, { type CalcPlan } from './PreciosCalc'

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`

/**
 * Precios a la vista: el precio sube con la cantidad de agentes (locales o
 * números de WhatsApp), no con lo que hace el agente. Tres planes, todas las
 * funciones en todos. Montos y cupos salen de lib/plans.ts y lib/planLimits.ts,
 * los mismos que cobra el sistema; los cupos se calculan aquí, en el servidor,
 * para respetar las variables de entorno.
 */
export default function Precios() {
  const plans: CalcPlan[] = OFFERED_PLANS.map((id) => ({
    id,
    label: PLAN_LABEL[id],
    monthly: PLAN_MONTHLY_CLP[id],
    setup: SETUP_FEE_BY_PLAN[id],
    agents: BUSINESS_LIMIT[id],
    replies: monthlyLimit(id),
  }))
  const waBase = `https://wa.me/${COMPANY_SALES_WHATSAPP.replace(/\D/g, '')}`

  return (
    <section id="precios" className="zv-sec zv-precios" data-section="precios" aria-labelledby="zv-precios-title">
      <div className="zv-col zv-col--wide">
        <header className="zv-head">
          <p className="zv-label">Precios</p>
          <h2 id="zv-precios-title" className="zv-h2">
            Tu precio, <em>según tus agentes.</em>
          </h2>
          <p className="zv-intro">
            Un pago al empezar, por dejarlo todo funcionando, y una mensualidad. El precio sube solo con la cantidad de
            agentes (locales o números de WhatsApp que atiendes); todas las funciones vienen en todos los planes. La
            puesta en marcha tiene la opción de pagarse en 3 cuotas.
          </p>
        </header>

        <PreciosCalc plans={plans} waBase={waBase} />

        {/* La tabla completa, para quien quiere ver todos los valores de una vez */}
        <details className="zv-pc-all" data-reveal>
          <summary>Ver todos los valores</summary>
          <div className="zv-pc-all-grid">
            <div>
              <p className="zv-setup-k">Al empezar, una sola vez · puesta en marcha</p>
              <ul>
                {plans.filter((p) => p.id !== 'INICIAL').map((p) => (
                  <li key={p.id}>
                    <span>{p.label}</span>
                    <strong>
                      {clp(p.setup)} <small>o 3 × {clp(Math.round(p.setup / 3))}</small>
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="zv-setup-k">Cada mes</p>
              <ul>
                {plans.filter((p) => p.id !== 'INICIAL').map((p) => (
                  <li key={p.id}>
                    <span>
                      {p.label} · {p.agents === null ? '4 o más agentes' : p.agents === 1 ? '1 agente' : `hasta ${p.agents} agentes`}
                    </span>
                    <strong>{clp(p.monthly)}/mes</strong>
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
