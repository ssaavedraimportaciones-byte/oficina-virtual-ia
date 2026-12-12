import { COMPANY_WHATSAPP_URL } from '@/lib/legal'
import {
  BUSINESS_LIMIT,
  PAID_PLANS,
  PLAN_LABEL,
  PLAN_MONTHLY_CLP,
  SETUP_FEE_BY_TIER,
  SETUP_FEE_EXTRA_CLP,
  SETUP_TIER_DESC,
  SETUP_TIER_EXAMPLE,
  SETUP_TIER_LABEL,
  SETUP_TIER_ORDER,
  type PaidPlan,
} from '@/lib/plans'
import { monthlyLimit } from '@/lib/planLimits'

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`

/** Valor de ejemplo de una hora agendada o un pedido, para la cuenta de cuándo se paga solo. */
const TICKET_EJEMPLO = 20_000

const PITCH: Record<PaidPlan, string> = {
  BASICO: 'Un local que no quiere perder más clientes en visto.',
  NEGOCIOS: 'Dos o tres locales, o varias marcas, en una sola cuenta.',
  ILIMITADO: 'Cadenas y agencias con muchos locales.',
}

/** El nivel que más se contrata: se destaca para que el cliente tenga un punto de partida. */
const COMMON_TIER = 'ESTANDAR' as const

/**
 * Precios a la vista: esconderlos detrás de un registro frena la venta. Los
 * montos salen de lib/plans.ts y los cupos de lib/usage.ts, los mismos que
 * cobra y aplica el sistema, para que la landing nunca prometa otra cosa.
 *
 * Dos números y nada más por tarjeta: lo que se paga al mes y lo que se paga una
 * vez al empezar. El detalle de la implementación va aparte, con ejemplos de
 * negocios reales para que cada uno se ubique sin saber de "canales".
 */
export default function Precios() {
  const basico = PLAN_MONTHLY_CLP.BASICO
  return (
    <section id="precios" className="zv-sec zv-precios" data-section="precios" aria-labelledby="zv-precios-title">
      <div className="zv-col zv-col--wide">
        <header className="zv-head">
          <p className="zv-label">Precios</p>
          <h2 id="zv-precios-title" className="zv-h2">
            Dos pagos, <em>nada más.</em>
          </h2>
          <p className="zv-intro">
            Primero, la puesta en marcha: un pago único que depende de lo que hará tu agente. Después, una mensualidad
            que depende de cuántos locales atiendes. Si cada hora o pedido te deja {clp(TICKET_EJEMPLO)}, la
            mensualidad básica se paga con {Math.ceil(basico / TICKET_EJEMPLO)} clientes que antes se perdían.
          </p>
        </header>

        {/* Paso 1: al empezar. Depende de qué hace el agente (no de cuántos locales). */}
        <div className="zv-setup" data-reveal>
          <div className="zv-setup-intro" data-reveal-item>
            <p className="zv-setup-k">Paso 1 · Al empezar, una sola vez</p>
            <h3 className="zv-setup-title">Puesta en marcha: ¿qué hará tu agente?</h3>
            <p className="zv-setup-lead">
              Nos encargamos de dejarlo todo funcionando: conectamos tu WhatsApp, cargamos tu información y lo
              probamos contigo antes de encenderlo.
            </p>
          </div>

          <ol className="zv-setup-tiers" data-reveal-item>
            {SETUP_TIER_ORDER.map((tier) => (
              <li key={tier} className={`zv-setup-tier${tier === COMMON_TIER ? ' zv-setup-tier--common' : ''}`}>
                {tier === COMMON_TIER && <span className="zv-setup-tier-badge">El más común</span>}
                <p className="zv-setup-tier-name">{SETUP_TIER_LABEL[tier]}</p>
                <p className="zv-setup-tier-price">{clp(SETUP_FEE_BY_TIER[tier])}</p>
                <p className="zv-setup-tier-desc">{SETUP_TIER_DESC[tier]}</p>
                <p className="zv-setup-tier-ex">Ej.: {SETUP_TIER_EXAMPLE[tier]}</p>
              </li>
            ))}
          </ol>

          <p className="zv-setup-foot" data-reveal-item>
            <span>
              <strong>¿Más de un local?</strong> Cada local adicional suma {clp(SETUP_FEE_EXTRA_CLP)} de puesta en marcha.
            </span>
          </p>
        </div>

        {/* Paso 2: cada mes. Depende de cuántos locales atiendes. Mismo marco que el paso 1. */}
        <div className="zv-setup zv-setup--mes" data-reveal>
          <div className="zv-setup-intro" data-reveal-item>
            <p className="zv-setup-k">Paso 2 · Cada mes</p>
            <h3 className="zv-setup-title">Mensualidad: ¿cuántos locales atiendes?</h3>
            <p className="zv-setup-lead">
              Todos los planes hacen lo mismo: atienden 24/7 por WhatsApp e Instagram, agendan, reservan y toman
              pedidos. Solo cambia cuántos locales incluye y cuántas respuestas al mes.
            </p>
          </div>
          <ul className="zv-price-grid" data-reveal-item>
            {PAID_PLANS.map((plan) => {
              const locales = BUSINESS_LIMIT[plan]
              const respuestas = monthlyLimit(plan)
              const featured = plan === 'BASICO'
              return (
                <li key={plan} className={`zv-price${featured ? ' zv-price--featured' : ''}`}>
                  {featured && <span className="zv-price-badge">Para partir</span>}
                  <h3 className="zv-price-name">{PLAN_LABEL[plan]}</h3>
                  <p className="zv-price-pitch">{PITCH[plan]}</p>
                  <p className="zv-price-amount">
                    {clp(PLAN_MONTHLY_CLP[plan])}
                    <span>/mes</span>
                  </p>
                  <p className="zv-price-iva">IVA incluido · sin permanencia</p>
                  <ul className="zv-price-list">
                    <li>{locales === null ? 'Locales sin límite' : locales === 1 ? '1 local' : `Hasta ${locales} locales`}</li>
                    <li>
                      {respuestas === null
                        ? 'Respuestas sin límite'
                        : `${respuestas.toLocaleString('es-CL')} respuestas al mes (unas ${Math.round(respuestas / 30).toLocaleString('es-CL')} al día)`}
                    </li>
                  </ul>
                  <a
                    href={COMPANY_WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`zv-btn${featured ? '' : ' zv-btn--ghost'}`}
                    data-magnetic
                    data-cursor="Contratar"
                  >
                    Contratar <span aria-hidden="true">↗</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </div>

        {/* La suma, dicha en simple: puesta en marcha + mensualidad de un local */}
        <div className="zv-totales" data-reveal>
          <p className="zv-setup-k" data-reveal-item>
            Así queda la cuenta, con un local y plan {PLAN_LABEL.BASICO}
          </p>
          <ul className="zv-totales-list" data-reveal-item>
            {SETUP_TIER_ORDER.map((tier) => (
              <li key={tier}>
                <span className="zv-totales-who">{SETUP_TIER_EXAMPLE[tier].split(',')[0]}</span>
                <span className="zv-totales-sum">
                  <strong>{clp(SETUP_FEE_BY_TIER[tier])}</strong> al empezar + <strong>{clp(basico)}</strong> al mes
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="zv-price-notes zv-precios-notes" data-reveal>
          <p data-reveal-item>
            <strong>Sin permanencia:</strong> cancelas cuando quieras desde tu cuenta y sigues usándolo hasta el final del mes ya pagado.
          </p>
        </div>
      </div>
    </section>
  )
}
