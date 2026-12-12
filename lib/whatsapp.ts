import type { ChannelCredentials } from './types'

export const GRAPH_VERSION = 'v20.0'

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

export async function sendWhatsAppMessage(
  to: string,
  text: string,
  credentials?: ChannelCredentials,
): Promise<void> {
  const { token, phoneNumberId } = resolveCredentials(credentials)
  if (!token || !phoneNumberId) {
    throw new Error('Faltan credenciales de WhatsApp para este negocio')
  }

  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: toWhatsAppFormat(text) },
      }),
    },
  )

  if (!res.ok) {
    throw new Error(`WhatsApp API respondió ${res.status}: ${await res.text()}`)
  }
}

/**
 * Marca el mensaje como leído y muestra «escribiendo…» al cliente mientras el
 * agente prepara la respuesta (WhatsApp lo apaga solo a los 25 s o al responder).
 * Es solo un detalle de naturalidad: si falla, la conversación sigue igual.
 */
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

  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
  })

  if (!res.ok) {
    throw new Error(`WhatsApp API respondió ${res.status}: ${await res.text()}`)
  }
}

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
    })
  } catch {
    // Mejor esfuerzo: no debe frenar la respuesta.
  }
}
