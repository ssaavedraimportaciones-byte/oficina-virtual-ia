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
  BASICO: 'Para un local que quiere dejar de perder clientes en visto.',
  NEGOCIOS: 'Para quien maneja más de un local o marca.',
  ILIMITADO: 'Para agencias y cadenas con muchos negocios.',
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
            Una mensualidad, según el tamaño de tu negocio. Y un pago único al empezar, según lo que tenga que hacer
            tu agente. Si cada hora o pedido te deja {clp(TICKET_EJEMPLO)}, el plan Básico se paga con{' '}
            {Math.ceil(basico / TICKET_EJEMPLO)} clientes que antes se perdían.
          </p>
        </header>

        {/* Paso 1: la mensualidad. Las tarjetas ya no repiten la implementación: va sola en el paso 2. */}
        <div className="zv-paso-head" data-reveal>
          <p className="zv-setup-k" data-reveal-item>
            Paso 1 · Cada mes
          </p>
          <h3 className="zv-setup-title" data-reveal-item>
            ¿Cuántos negocios vas a atender?
          </h3>
          <p className="zv-setup-lead" data-reveal-item>
            Todos los planes atienden 24/7 por WhatsApp e Instagram, con agenda, reservas de mesa, pedidos y notas de
            voz. Cambia solo cuántos negocios y cuántas respuestas al mes.
          </p>
        </div>
        <ul className="zv-price-grid" data-reveal>
          {PAID_PLANS.map((plan) => {
            const negocios = BUSINESS_LIMIT[plan]
            const respuestas = monthlyLimit(plan)
            const featured = plan === 'BASICO'
            return (
              <li key={plan} className={`zv-price${featured ? ' zv-price--featured' : ''}`} data-reveal-item>
                {featured && <span className="zv-price-badge">El de casi todos</span>}
                <h3 className="zv-price-name">{PLAN_LABEL[plan]}</h3>
                <p className="zv-price-pitch">{PITCH[plan]}</p>
                <p className="zv-price-amount">
                  {clp(PLAN_MONTHLY_CLP[plan])}
                  <span>/mes</span>
                </p>
                <p className="zv-price-iva">IVA incluido · sin permanencia</p>
                <ul className="zv-price-list">
                  <li>{negocios === null ? 'Negocios sin límite' : negocios === 1 ? '1 negocio' : `Hasta ${negocios} negocios`}</li>
                  <li>
                    {respuestas === null ? 'Respuestas sin límite' : `${respuestas.toLocaleString('es-CL')} respuestas del agente al mes`}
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

        {/* Paso 2: la implementación, una sola vez, según lo que hace el agente (no según el plan). */}
        <div className="zv-setup" data-reveal>
          <div className="zv-setup-intro" data-reveal-item>
            <p className="zv-setup-k">Paso 2 · Puesta en marcha</p>
            <h3 className="zv-setup-title">La puesta en marcha</h3>
            <p className="zv-setup-lead">
              Un pago único al empezar. Nos encargamos de dejarlo todo funcionando: conectamos tu WhatsApp,
              cargamos tu información y lo probamos contigo. No depende del plan, sino de lo que tu agente tenga que hacer.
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

        {/* La suma, dicha en simple: lo que de verdad paga un negocio de un local */}
        <div className="zv-totales" data-reveal>
          <p className="zv-setup-k" data-reveal-item>
            En total, con un local y plan Básico
          </p>
          <ul className="zv-totales-list" data-reveal-item>
            {SETUP_TIER_ORDER.map((tier) => (
              <li key={tier}>
                <span className="zv-totales-who">{SETUP_TIER_EXAMPLE[tier].split(',')[0]}</span>
                <span className="zv-totales-sum">
                  <strong>{clp(SETUP_FEE_BY_TIER[tier])}</strong> una vez + <strong>{clp(basico)}</strong> al mes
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
