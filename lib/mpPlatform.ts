import { prisma } from './db'
import { appUrl } from './auth'
import { isPaidPlan, PLAN_MONTHLY_CLP, PLAN_LABEL, SETUP_FEE_BY_TIER, type PaidPlan } from './plans'
import type { SetupTier } from './plans'

/**
 * Cobro de ZeroVisto a sus propios clientes, con la cuenta de Mercado Pago
 * empresa de ZeroVisto (no la de cada negocio: esa es para que el negocio le
 * cobre a SUS clientes). Dos cosas:
 *
 *  1. La mensualidad del plan → una SUSCRIPCIÓN de Mercado Pago (preapproval):
 *     el cliente autoriza una vez y se le cobra solo cada mes.
 *  2. La implementación (pago único) → un LINK de pago (preference).
 *
 * Igual que Stripe: si no está configurado (sin MP_PLATFORM_ACCESS_TOKEN),
 * todo se degrada con un error claro en vez de explotar. Así conviven ambos y
 * se puede migrar sin apagar nada.
 *
 * Nada se activa por un aviso del webhook: se consulta el pago o la
 * suscripción a la API con el token de la plataforma antes de tocar el plan.
 */

const API = 'https://api.mercadopago.com'
const TIMEOUT_MS = 10_000

export function mpPlatformConfigured(): boolean {
  return Boolean(process.env.MP_PLATFORM_ACCESS_TOKEN)
}

function token(): string {
  const t = process.env.MP_PLATFORM_ACCESS_TOKEN
  if (!t) throw new Error('Falta MP_PLATFORM_ACCESS_TOKEN: el cobro por Mercado Pago no está configurado.')
  return t
}

async function mp(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
}

/**
 * Crea la suscripción mensual del plan y devuelve el link para que el cliente
 * la autorice con su tarjeta. `external_reference` lleva el userId y el plan,
 * para saber a quién activar cuando Mercado Pago confirme.
 */
export async function createPlanSubscription(
  userId: string,
  email: string,
  plan: PaidPlan,
  /** Mensualidad a cobrar (nivel del agente y locales, ver monthlyTotal). Sin ella, el precio de referencia del plan. */
  monthlyAmount?: number,
): Promise<string> {
  const amount = monthlyAmount ?? PLAN_MONTHLY_CLP[plan]
  const res = await mp('/preapproval', {
    method: 'POST',
    body: JSON.stringify({
      reason: `ZeroVisto · Plan ${PLAN_LABEL[plan]}`,
      external_reference: `plan:${userId}:${plan}`,
      payer_email: email,
      back_url: `${appUrl()}/account`,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: amount,
        currency_id: 'CLP',
      },
      status: 'pending',
    }),
  })
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { id?: string; init_point?: string }
  if (!data.init_point) throw new Error('Mercado Pago no devolvió el link de la suscripción.')
  if (data.id) await prisma.user.update({ where: { id: userId }, data: { mpPreapprovalId: data.id } })
  return data.init_point
}

/** Crea el link de pago único de la implementación de un negocio. */
export async function createSetupPaymentLink(
  userId: string,
  businessId: string,
  tier: SetupTier,
): Promise<string> {
  const amount = SETUP_FEE_BY_TIER[tier]
  const res = await mp('/checkout/preferences', {
    method: 'POST',
    body: JSON.stringify({
      items: [
        {
          title: 'ZeroVisto · Puesta en marcha',
          quantity: 1,
          unit_price: amount,
          currency_id: 'CLP',
        },
      ],
      // La puesta en marcha se puede pagar hasta en 3 cuotas con tarjeta de crédito
      payment_methods: { installments: 3 },
      external_reference: `setup:${userId}:${businessId}`,
      back_urls: { success: `${appUrl()}/panel/${businessId}`, pending: `${appUrl()}/panel/${businessId}`, failure: `${appUrl()}/panel/${businessId}` },
      notification_url: `${appUrl()}/api/webhooks/mp-platform`,
    }),
  })
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = (await res.json()) as { init_point?: string }
  if (!data.init_point) throw new Error('Mercado Pago no devolvió el link de pago.')
  return data.init_point
}

interface MpPaymentDetail {
  status: string
  amount: number
  externalReference: string | null
  id: string
}

export async function getPlatformPayment(paymentId: string): Promise<MpPaymentDetail | null> {
  if (!/^\d+$/.test(paymentId)) return null
  const res = await mp(`/v1/payments/${paymentId}`)
  if (!res.ok) return null
  const data = (await res.json()) as { status?: string; external_reference?: string | null; transaction_amount?: number; id?: number }
  return {
    status: data.status ?? 'unknown',
    amount: Number(data.transaction_amount ?? 0),
    externalReference: data.external_reference ?? null,
    id: String(data.id ?? paymentId),
  }
}

interface MpPreapprovalDetail {
  status: string
  externalReference: string | null
}

export async function getPreapproval(preapprovalId: string): Promise<MpPreapprovalDetail | null> {
  const res = await mp(`/preapproval/${encodeURIComponent(preapprovalId)}`)
  if (!res.ok) return null
  const data = (await res.json()) as { status?: string; external_reference?: string | null }
  return { status: data.status ?? 'unknown', externalReference: data.external_reference ?? null }
}

/** `plan:<userId>:<PLAN>` o `setup:<userId>:<businessId>`. */
export function parseReference(ref: string | null): { kind: 'plan'; userId: string; plan: string } | { kind: 'setup'; userId: string; businessId: string } | null {
  if (!ref) return null
  const [kind, a, b] = ref.split(':')
  if (kind === 'plan' && a && b) return { kind: 'plan', userId: a, plan: b }
  if (kind === 'setup' && a && b) return { kind: 'setup', userId: a, businessId: b }
  return null
}

/** Registra un pago único (implementación) sin duplicar, y marca el local pagado. */
export async function recordSetupPaid(detail: MpPaymentDetail, businessId: string, userId: string): Promise<void> {
  await prisma.payment.upsert({
    where: { stripeInvoiceId: `mp:${detail.id}` },
    create: { stripeInvoiceId: `mp:${detail.id}`, userId, amountClp: detail.amount, method: 'mercadopago', status: 'pagado', paidAt: new Date() },
    update: {},
  })
  await prisma.business.updateMany({
    where: { id: businessId, setupFeePaidAt: null },
    data: { setupFeePaidAt: new Date() },
  })
}

/** Activa el plan del usuario cuando la suscripción queda autorizada. */
export async function activatePlan(userId: string, plan: string): Promise<void> {
  if (!isPaidPlan(plan)) return
  await prisma.user.updateMany({ where: { id: userId }, data: { plan, planPausedAt: null } })
}

/**
 * Pausa o reanuda la suscripción en Mercado Pago (temporada baja). En pausa,
 * Mercado Pago no cobra las cuotas siguientes; al reanudar, vuelve a cobrar.
 */
export async function setSubscriptionPaused(preapprovalId: string, paused: boolean): Promise<void> {
  const res = await mp(`/preapproval/${encodeURIComponent(preapprovalId)}`, {
    method: 'PUT',
    body: JSON.stringify({ status: paused ? 'paused' : 'authorized' }),
  })
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}: ${(await res.text()).slice(0, 200)}`)
}

/** La cuota mensual registrada como pago, sin duplicar. */
export async function recordSubscriptionPaid(detail: MpPaymentDetail, userId: string): Promise<void> {
  await prisma.payment.upsert({
    where: { stripeInvoiceId: `mp:${detail.id}` },
    create: { stripeInvoiceId: `mp:${detail.id}`, userId, amountClp: detail.amount, method: 'mercadopago', status: 'pagado', paidAt: new Date() },
    update: {},
  })
}
