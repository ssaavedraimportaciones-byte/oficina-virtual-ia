import type { ChannelCredentials } from './types'

export const GRAPH_VERSION = 'v24.0'

/**
 * Resuelve las credenciales a usar: primero las propias del negocio, y si no
 * las cargó, las de las variables de entorno. Eso permite tanto una agencia
 * con una sola app de Meta para todos sus clientes como negocios con su propia
 * cuenta conectada.
 */
export function resolveCredentials(credentials?: ChannelCredentials) {
  return {
    token: credentials?.whatsappAccessToken || process.env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: credentials?.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID,
  }
}

/**
 * Los modelos escriben en Markdown (`**negrita**`, `### título`, `[texto](url)`),
 * pero WhatsApp tiene su propio formato: `*negrita*`, `_cursiva_`, y los links
 * van sueltos. Sin esto el cliente ve los asteriscos dobles tal cual.
 */
export function toWhatsAppFormat(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/__(.+?)__/g, '_$1_')
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1: $2')
}

/** Meta rechaza textos de más de 4096 caracteres. */
export const WHATSAPP_MAX_TEXT = 4096

/**
 * Parte un texto largo en trozos que entren en un mensaje de WhatsApp, cortando
 * donde se pueda (párrafo, línea, oración, espacio) para no partir palabras.
 */
export function splitWhatsAppText(text: string, max = WHATSAPP_MAX_TEXT): string[] {
  if (text.length <= max) return [text]
  const chunks: string[] = []
  let rest = text
  while (rest.length > max) {
    const window = rest.slice(0, max)
    const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf('. '), window.lastIndexOf(' '))
    const at = cut > max * 0.5 ? cut + 1 : max
    chunks.push(rest.slice(0, at).trimEnd())
    rest = rest.slice(at).trimStart()
  }
  if (rest) chunks.push(rest)
  return chunks
}

/**
 * Traduce un error de la API de Meta a algo que entienda quien mira el panel,
 * en vez de mostrarle el JSON crudo. Conserva el código por si hay que buscarlo.
 */
export function describeWhatsAppError(status: number, raw: string): string {
  let code: number | undefined
  let detail = ''
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string; error_data?: { details?: string } } }
    code = parsed.error?.code
    detail = parsed.error?.error_data?.details || parsed.error?.message || ''
  } catch {
    detail = raw.slice(0, 200)
  }
  if (code === 131047) {
    return 'Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp solo permite escribirle con una plantilla aprobada (código 131047).'
  }
  if (code === 131026) return 'El mensaje no se pudo entregar: el número no tiene WhatsApp o lo bloqueó (código 131026).'
  if (code === 131048 || code === 130429 || code === 80007) return `WhatsApp limitó los envíos de este número por un momento (código ${code}). Reintenta en un rato.`
  if (code === 190 || status === 401) return 'El token de WhatsApp venció o es inválido. Vuelve a conectar el número (código 190).'
  if (code === 132000 || code === 132001 || code === 132012) return `La plantilla de WhatsApp no existe o está mal armada (código ${code}).`
  return `WhatsApp respondió ${status}${code ? ` (código ${code})` : ''}${detail ? `: ${detail}` : ''}`
}

const SEND_TIMEOUT_MS = 15_000
const SEND_RETRIES = 2

function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const asked = Number(retryAfter)
  if (Number.isFinite(asked) && asked > 0) return Math.min(asked * 1000, 3000)
  return 500 * 2 ** attempt
}

/**
 * POST a la API de mensajes con tiempo límite y reintento ante lo transitorio
 * (red, 429, 5xx). Un 4xx distinto de 429 no se reintenta: es un error del
 * pedido y repetirlo no lo arregla. Devuelve el JSON de la respuesta.
 */
async function postMessage(
  phoneNumberId: string,
  token: string,
  payload: Record<string, unknown>,
): Promise<{ messages?: Array<{ id?: string }> }> {
  let lastError: unknown
  for (let attempt = 0; attempt <= SEND_RETRIES; attempt += 1) {
    try {
      const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })
      if (res.ok) return (await res.json().catch(() => ({}))) as { messages?: Array<{ id?: string }> }
      const error = new Error(describeWhatsAppError(res.status, await res.text()))
      if (res.status !== 429 && res.status < 500) throw Object.assign(error, { permanent: true })
      lastError = error
      if (attempt < SEND_RETRIES) await new Promise((r) => setTimeout(r, retryDelayMs(attempt, res.headers.get('retry-after'))))
    } catch (error) {
      if ((error as { permanent?: boolean }).permanent) throw error
      lastError = error
      if (attempt < SEND_RETRIES) await new Promise((r) => setTimeout(r, retryDelayMs(attempt, null)))
    }
  }
  throw lastError instanceof Error ? lastError : new Error('No se pudo enviar el mensaje de WhatsApp')
}

/**
 * Manda un texto. Si pasa de 4096 caracteres lo parte en varios mensajes.
 * Devuelve el ID (wamid) del primer mensaje enviado: sirve para enlazar los
 * estados de entrega que Meta avisa después (leído, fallido…).
 */
export async function sendWhatsAppMessageWithId(
  to: string,
  text: string,
  credentials?: ChannelCredentials,
): Promise<string | undefined> {
  const { token, phoneNumberId } = resolveCredentials(credentials)
  if (!token || !phoneNumberId) {
    throw new Error('Faltan credenciales de WhatsApp para este negocio')
  }

  let firstId: string | undefined
  for (const chunk of splitWhatsAppText(toWhatsAppFormat(text))) {
    const out = await postMessage(phoneNumberId, token, {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: chunk },
    })
    firstId ??= out.messages?.[0]?.id
  }
  return firstId
}

/**
 * Manda una plantilla aprobada por Meta. Es la única forma de escribirle a
 * alguien que no escribió en las últimas 24 horas (ver lib/plantillas.ts).
 * Los valores van en el orden de las variables del cuerpo: {{1}}, {{2}}…
 */
export async function sendWhatsAppTemplate(
  to: string,
  name: string,
  language: string,
  values: string[],
  credentials?: ChannelCredentials,
): Promise<void> {
  const { token, phoneNumberId } = resolveCredentials(credentials)
  if (!token || !phoneNumberId) {
    throw new Error('Faltan credenciales de WhatsApp para este negocio')
  }

  await postMessage(phoneNumberId, token, {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name,
      language: { code: language },
      ...(values.length > 0
        ? { components: [{ type: 'body', parameters: values.map((text) => ({ type: 'text', text })) }] }
        : {}),
    },
  })
}

/** Igual que `sendWhatsAppMessageWithId`, para quien no necesita el ID del mensaje. */
export async function sendWhatsAppMessage(to: string, text: string, credentials?: ChannelCredentials): Promise<void> {
  await sendWhatsAppMessageWithId(to, text, credentials)
}

/**
 * Marca el mensaje como leído y muestra «escribiendo…» al cliente mientras el
 * agente prepara la respuesta (WhatsApp lo apaga solo a los 25 s o al responder).
 * Es solo un detalle de naturalidad: si falla, la conversación sigue igual.
 */
export async function sendWhatsAppTyping(messageId: string, credentials?: ChannelCredentials): Promise<void> {
  try {
    const { token, phoneNumberId } = resolveCredentials(credentials)
    if (!token || !phoneNumberId || !messageId) return
    await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
        typing_indicator: { type: 'text' },
      }),
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    // Mejor esfuerzo: no debe frenar la respuesta.
  }
}
