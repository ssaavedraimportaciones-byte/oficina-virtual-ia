import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Khipu: cobro por transferencia que se confirma solo.
 *
 * Hasta ahora, cuando el cliente transfería, alguien del local tenía que
 * mirar el comprobante y confirmar a mano (o el agente lo leía y lo cruzaba,
 * que ayuda pero no es prueba: una imagen se edita). Con Khipu el cliente
 * transfiere desde su propio banco por un link, y Khipu avisa cuando la plata
 * llegó de verdad. Nadie revisa nada.
 *
 * La plata va a la cuenta de cobro del negocio, no a la nuestra: cada local
 * usa su propia clave.
 *
 * Documentación: API 3.0 de pagos instantáneos, https://payment-api.khipu.com
 */

const API = 'https://payment-api.khipu.com/v3'
const TIMEOUT_MS = 10_000

export interface KhipuPayment {
  paymentId: string
  /** Donde mandar al cliente: elige banco y transfiere. */
  paymentUrl: string
  /** Transferencia simplificada (la más rápida, sin entrar a la web del banco). */
  simplifiedUrl: string | null
}

async function khipu(apiKey: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
}

/** Valida la clave antes de guardarla: pedir la lista de bancos no cobra nada. */
export async function checkKhipuKey(apiKey: string): Promise<boolean> {
  try {
    const res = await khipu(apiKey, '/banks')
    return res.ok
  } catch {
    return false
  }
}

/**
 * Crea el cobro. `transactionId` es nuestro id de pedido: es lo que llega de
 * vuelta en la notificación y lo que permite saber qué pedido pagar.
 */
export async function createKhipuPayment(
  apiKey: string,
  input: {
    orderId: string
    amount: number
    subject: string
    expiresAt: Date
    notifyUrl: string
    returnUrl?: string
  },
): Promise<KhipuPayment> {
  const res = await khipu(apiKey, '/payments', {
    method: 'POST',
    body: JSON.stringify({
      amount: input.amount,
      currency: 'CLP',
      subject: input.subject.slice(0, 255),
      transaction_id: input.orderId,
      expires_date: input.expiresAt.toISOString(),
      notify_url: input.notifyUrl,
      notify_api_version: '3.0',
      ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
    }),
  })
  if (!res.ok) {
    throw new Error(`Khipu respondió ${res.status}: ${(await res.text()).slice(0, 300)}`)
  }
  const data = (await res.json()) as {
    payment_id?: string
    payment_url?: string
    simplified_transfer_url?: string
  }
  if (!data.payment_id || !data.payment_url) throw new Error('Khipu no devolvió el link de pago.')
  return {
    paymentId: data.payment_id,
    paymentUrl: data.payment_url,
    simplifiedUrl: data.simplified_transfer_url ?? null,
  }
}

export interface KhipuStatus {
  /** pending = no ha empezado, verifying = transfiriendo, done = plata confirmada. */
  status: string
  amount: number
  transactionId: string | null
}

/** Consulta el pago. Es la fuente de verdad: la notificación solo avisa. */
export async function getKhipuPayment(apiKey: string, paymentId: string): Promise<KhipuStatus | null> {
  const res = await khipu(apiKey, `/payments/${encodeURIComponent(paymentId)}`)
  if (!res.ok) return null
  const data = (await res.json()) as { status?: string; amount?: number | string; transaction_id?: string }
  return {
    status: data.status ?? '',
    amount: Number(data.amount ?? 0),
    transactionId: data.transaction_id ?? null,
  }
}

/**
 * Comprueba la firma del aviso de Khipu: cabecera `x-khipu-signature` con
 * `t=<milisegundos>,s=<firma>`, donde la firma es HMAC-SHA256 en base64 de
 * `"<t>.<cuerpo tal cual llegó>"` con el secreto del comercio.
 *
 * Se verifica sobre el cuerpo SIN tocar: cualquier reordenar o reformatear el
 * JSON cambia la firma. La ventana de tiempo descarta un aviso viejo que
 * alguien guarde para reenviarlo después.
 */
export function verifyKhipuSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  now: Date = new Date(),
  toleranceMs = 10 * 60 * 1000,
): boolean {
  if (!header || !secret) return false
  let t: string | null = null
  let s: string | null = null
  for (const part of header.split(',')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const key = part.slice(0, i).trim()
    const value = part.slice(i + 1).trim()
    if (key === 't') t = value
    if (key === 's') s = value
  }
  if (!t || !s) return false

  const stamp = Number(t)
  if (!Number.isFinite(stamp) || Math.abs(now.getTime() - stamp) > toleranceMs) return false

  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('base64')
  const a = Buffer.from(expected)
  const b = Buffer.from(s)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Lo que nos sirve del aviso: a qué pedido corresponde y por cuánto. */
export interface KhipuNotification {
  paymentId: string
  transactionId: string
  amount: number
  currency: string
}

export function parseKhipuNotification(rawBody: string): KhipuNotification | null {
  try {
    const data = JSON.parse(rawBody) as Record<string, unknown>
    const paymentId = typeof data.payment_id === 'string' ? data.payment_id : ''
    const transactionId = typeof data.transaction_id === 'string' ? data.transaction_id : ''
    if (!paymentId || !transactionId) return null
    return {
      paymentId,
      transactionId,
      amount: Number(data.amount ?? 0),
      currency: typeof data.currency === 'string' ? data.currency : '',
    }
  } catch {
    return null
  }
}
