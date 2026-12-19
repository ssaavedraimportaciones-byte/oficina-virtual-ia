import type { Plan, SetupTier } from './generated/prisma/enums'

export type { SetupTier }

/**
 * Los planes pagos, en un solo lugar: cuántos negocios incluye cada uno, en
 * qué orden (para "el mejor plan entre los dueños"), y qué variable de
 * entorno trae su precio de Stripe. `lib/billing.ts` (cobro) y `lib/usage.ts`
 * (cupo de respuestas) leen de acá para no definir los mismos tramos dos veces.
 *
 * FREE es la cuenta sin plan contratado: 1 negocio, sin pago. No se ofrece como
 * plan: el modelo comercial es implementación más mensualidad. Los tres planes pagos se
 * diferencian por cuántos negocios puede tener el cliente, no por cupo de
 * mensajes (ese cupo también escala, pero es secundario a la razón de pagar
 * más: manejar más de un negocio).
 */
export type PlanName = Plan

export const PLAN_ORDER = ['FREE', 'INICIAL', 'BASICO', 'NEGOCIOS', 'ILIMITADO'] as const satisfies readonly PlanName[]

/** Los tres planes que se pagan en Stripe, de menor a mayor. FREE no se cobra. */
export const PAID_PLANS = ['INICIAL', 'BASICO', 'NEGOCIOS', 'ILIMITADO'] as const satisfies readonly PlanName[]
export type PaidPlan = (typeof PAID_PLANS)[number]

/**
 * El plan Inicial está listo pero no se ofrece hasta que se defina su precio:
 * no aparece en la landing, en Mi cuenta ni se puede contratar.
 */
export const PLAN_INICIAL_ON = false
/** Los planes que se pueden contratar hoy. */
export const OFFERED_PLANS: readonly PaidPlan[] = PAID_PLANS.filter((p) => p !== 'INICIAL' || PLAN_INICIAL_ON)

const RANK: Record<PlanName, number> = Object.fromEntries(PLAN_ORDER.map((p, i) => [p, i])) as Record<
  PlanName,
  number
>

/** Compara dos planes: positivo si `a` es mejor que `b`. Para "el mejor plan entre los dueños". */
export function comparePlans(a: PlanName, b: PlanName): number {
  return RANK[a] - RANK[b]
}

/** Negocios propios que permite cada plan. `null` = sin límite. */
export const BUSINESS_LIMIT: Record<PlanName, number | null> = {
  FREE: 1,
  INICIAL: 1,
  BASICO: 1,
  NEGOCIOS: 3,
  ILIMITADO: null,
}

export const PLAN_LABEL: Record<PlanName, string> = {
  FREE: 'Sin plan contratado',
  // Lo pidieron en la encuesta los negocios de una sola persona (poco volumen).
  INICIAL: 'Inicial',
  BASICO: 'Básico',
  // «Negocios» chocaba con «1 negocio / hasta 3 negocios» de las tarjetas: se leía como otra cosa.
  NEGOCIOS: 'Pro',
  ILIMITADO: 'Ilimitado',
}

/**
 * Mensualidad de cada plan en CLP, IVA incluido. El precio sube con la
 * cantidad de agentes (locales o números de WhatsApp que se atienden), no con
 * lo que hace el agente: todos los planes traen todas las funciones.
 * Básico = 1 agente, Pro = hasta 3, Ilimitado = 4 o más. Es lo que cobra
 * Mercado Pago (`createPlanSubscription`).
 *
 * A la altura de lo que el agente hace de verdad (no es un árbol de botones):
 * entiende lenguaje natural, agenda horas y reservas de mesa con croquis,
 * toma pedidos con catálogo y stock, escucha notas de voz, deriva a una
 * persona cuando corresponde.
 * Referencia de precios de herramientas de WhatsApp (Whaticket, Callbell,
 * Landbot, Kommo): unos USD 15–80 al mes sin contar WhatsApp ni IA, que suelen
 * cobrarse aparte. Cifras de comparadores, no de páginas oficiales.
 */
export const PLAN_MONTHLY_CLP: Record<PaidPlan, number> = {
  INICIAL: 29_000,
  BASICO: 39_990,
  NEGOCIOS: 89_990,
  ILIMITADO: 179_990,
}

/**
 * Puesta en marcha, un solo pago por plan (no por agente): Básico 1 agente,
 * Pro hasta 3, Ilimitado 4 o más. Se puede pagar en 3 cuotas con tarjeta.
 */
export const SETUP_FEE_BY_PLAN: Record<PaidPlan, number> = {
  INICIAL: 99_990,
  BASICO: 99_990,
  NEGOCIOS: 149_990,
  ILIMITADO: 249_990,
}

/**
 * Pago único de puesta en marcha según el nivel del agente. Ya no fija el
 * precio al cliente (eso es `SETUP_FEE_BY_PLAN`): queda como referencia
 * interna en el panel de administración.
 */
export const SETUP_FEE_BY_TIER: Record<SetupTier, number> = {
  SIMPLE: 99_990,
  ESTANDAR: 149_990,
  AVANZADO: 199_990,
}

/** Plan que corresponde a una cantidad de agentes (locales o números de WhatsApp). */
export function planForAgents(agents: number): Exclude<PaidPlan, 'INICIAL'> {
  if (agents <= 1) return 'BASICO'
  if (agents <= 3) return 'NEGOCIOS'
  return 'ILIMITADO'
}

export const SETUP_TIER_ORDER = ['SIMPLE', 'ESTANDAR', 'AVANZADO'] as const satisfies readonly SetupTier[]

export const SETUP_TIER_LABEL: Record<SetupTier, string> = {
  SIMPLE: 'Simple',
  ESTANDAR: 'Estándar',
  AVANZADO: 'Avanzado',
}

/** Qué incluye cada nivel, en palabras del dueño del negocio (sin "canales" ni "integraciones"). */
export const SETUP_TIER_DESC: Record<SetupTier, string> = {
  SIMPLE: 'Responde, agenda horas o toma pedidos por WhatsApp. Sin cobrar por el chat.',
  ESTANDAR: 'Lo anterior, y además cobra por el chat (transferencia o Mercado Pago) y avisa a la cocina o cuando se acaba el stock.',
  AVANZADO: 'Restaurante completo: reservas de mesa en el plano del local, pedidos y cobros.',
}

/** Negocios típicos de cada nivel, para que el cliente se ubique solo. */
export const SETUP_TIER_EXAMPLE: Record<SetupTier, string> = {
  SIMPLE: 'Peluquería, uñas, taller, consulta',
  ESTANDAR: 'Food truck, tienda, pastelería, delivery',
  AVANZADO: 'Restaurante con salón y terraza',
}

/**
 * Cobro de Meta por responder (mensajes de servicio) en Chile, desde el 1 de
 * octubre de 2026: las primeras 1.000 respuestas del mes de cada número son
 * gratis; desde la 1.001, unos $17,66 cada una. Lo cobra Meta directo en la
 * cuenta del negocio, no ZeroVisto. Referencial: revisar la tabla de Meta.
 */
export const META_FREE_REPLIES_PER_NUMBER = 1000
export const META_REPLY_CLP = 17.66

/** Variable de entorno que trae el Price de Stripe de cada plan pago. */
export const PLAN_PRICE_ENV: Record<PaidPlan, string> = {
  INICIAL: 'STRIPE_PRICE_ID_INICIAL',
  BASICO: 'STRIPE_PRICE_ID_BASICO',
  NEGOCIOS: 'STRIPE_PRICE_ID_NEGOCIOS',
  ILIMITADO: 'STRIPE_PRICE_ID_ILIMITADO',
}

/** Acepta cualquier string para poder validar datos externos (Stripe) sin un cast previo. */
export function isPaidPlan(plan: string): plan is PaidPlan {
  return (PAID_PLANS as readonly string[]).includes(plan)
}
