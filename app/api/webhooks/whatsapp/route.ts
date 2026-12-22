import { after, NextRequest, NextResponse } from 'next/server'
import { handleIncomingMessage } from '@/lib/agentPipeline'
import { decryptCredentials, findBusinessByChannelId, isDeliveryStatus, setDeliveryStatus } from '@/lib/store'
import { describeWhatsAppError, sendWhatsAppMessageWithId, sendWhatsAppTyping } from '@/lib/whatsapp'
import type { Business } from '@/lib/types'
import { safeEqual, verifyMetaSignature } from '@/lib/webhookSignature'
import { recordWebhook, type WebhookChangeOutcome } from '@/lib/webhookLog'
import { recordIncident } from '@/lib/incidents'
import { audioMessageText } from '@/lib/incomingMedia'
import { receiptMessageText } from '@/lib/receipts'
import { POSITIVE_REACTIONS, locationText, orderText } from '@/lib/whatsappInbound'

// Handshake de verificación que pide Meta al configurar el webhook.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const mode = params.get('hub.mode')
  const token = params.get('hub.verify_token')
  const challenge = params.get('hub.challenge')

  if (mode === 'subscribe' && safeEqual(token, process.env.WHATSAPP_VERIFY_TOKEN)) {
    return new NextResponse(challenge, { status: 200 })
  }
  return new NextResponse('Token inválido', { status: 403 })
}

interface WhatsAppMessage {
  id?: string
  from: string
  type: string
  text?: { body: string }
  audio?: { id?: string }
  image?: { id?: string }
  button?: { text?: string }
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } }
  location?: { latitude?: number; longitude?: number; name?: string; address?: string }
  reaction?: { message_id?: string; emoji?: string }
  order?: { catalog_id?: string; text?: string; product_items?: Array<{ product_retailer_id?: string; quantity?: number; item_price?: number; currency?: string }> }
}

/** Estado de entrega de un mensaje que mandamos (Meta lo avisa aparte, después del envío). */
interface WhatsAppStatus {
  id?: string
  status?: string
  errors?: Array<{ code?: number; title?: string; message?: string; error_data?: { details?: string } }>
}

interface WhatsAppWebhookBody {
  entry?: Array<{
    changes?: Array<{
      field?: string
      value?: {
        metadata?: { phone_number_id?: string }
        contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>
        messages?: WhatsAppMessage[]
        statuses?: WhatsAppStatus[]
      }
    }>
  }>
}

const MEDIA_LABELS: Record<string, string> = {
  audio: 'un audio',
  voice: 'un audio',
  image: 'una imagen',
  video: 'un video',
  sticker: 'un sticker',
  document: 'un archivo',
  location: 'una ubicación',
  contacts: 'un contacto',
}

/**
 * Lo que dijo el contacto, en texto. Los botones y listas traen el texto de
 * la opción elegida. Audios, fotos y demás el agente no los puede ver: se
 * registran como una nota para que conteste pidiendo que lo escriba, en vez
 * de dejar al cliente sin respuesta.
 */
function messageText(message: WhatsAppMessage): string | null {
  if (message.type === 'text') return message.text?.body ?? null
  if (message.type === 'location' && message.location) return locationText(message.location)
  if (message.type === 'order' && message.order) return orderText(message.order)
  if (message.type === 'reaction') {
    const emoji = message.reaction?.emoji
    return emoji && POSITIVE_REACTIONS.has(emoji) ? `[El contacto reaccionó con ${emoji} a tu último mensaje]` : null
  }
  if (message.type === 'button') return message.button?.text ?? null
  if (message.type === 'interactive') {
    return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? null
  }
  const label = MEDIA_LABELS[message.type]
  return label ? `[El contacto envió ${label}]` : null
}

/**
 * El texto del mensaje. Las notas de voz se transcriben para que el agente
 * pueda responderlas; si no se puede (sin servicio de voz, falla de red), queda
 * el aviso de siempre y el agente le pide al cliente que lo escriba.
 */
async function resolveText(message: WhatsAppMessage, business: Business): Promise<string | null> {
  // Una foto de un cliente con un pedido esperando pago es su comprobante: se lee y se verifica.
  if (message.type === 'image' && message.image?.id) {
    try {
      const receipt = await receiptMessageText(business, message.from, message.image.id, decryptCredentials(business.credentials))
      if (receipt) return receipt
    } catch (error) {
      console.error('[webhook whatsapp] no se pudo revisar el comprobante:', error)
    }
  }
  if (message.type === 'audio' && message.audio?.id) {
    try {
      const transcript = await audioMessageText(message.audio.id, decryptCredentials(business.credentials))
      if (transcript) return transcript
    } catch (error) {
      console.error('[webhook whatsapp] no se pudieron leer las credenciales para el audio:', error)
    }
  }
  return messageText(message)
}

// Da margen al debounce de ráfagas más la respuesta del modelo con herramientas.
export const maxDuration = 60

async function processWebhook(body: WhatsAppWebhookBody): Promise<WebhookChangeOutcome[]> {
  const outcomes: WebhookChangeOutcome[] = []
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value
      const contact = value?.contacts?.[0]
      // El número al que le escribieron define de qué negocio es el mensaje.
      const phoneNumberId = value?.metadata?.phone_number_id
      const messages = value?.messages ?? []
      const outcome: WebhookChangeOutcome = {
        field: change.field ?? 'desconocido',
        phoneNumberId: phoneNumberId ?? null,
        matched: false,
        messages: messages.length,
        statuses: value?.statuses?.length ?? 0,
        types: messages.map((message) => message.type),
      }
      outcomes.push(outcome)
      if (!phoneNumberId) continue

      const business = await findBusinessByChannelId('whatsapp', phoneNumberId)
      if (!business) continue
      outcome.matched = true

      // Mensajes nuestros que Meta no pudo entregar (número bloqueado, fuera de las 24 h, plantilla
      // pausada…): antes quedaban como «enviados» en el panel y nadie se enteraba. Queda un incidente
      // sin datos del cliente, con el motivo ya traducido.
      for (const status of value?.statuses ?? []) {
        if (status.id && isDeliveryStatus(status.status)) {
          await setDeliveryStatus(business.id, status.id, status.status).catch((error) => {
            console.error('[webhook whatsapp] no se pudo guardar el estado de entrega:', error)
          })
        }
        if (status.status !== 'failed') continue
        const error = status.errors?.[0]
        await recordIncident({
          source: 'whatsapp',
          severity: error?.code === 131047 || error?.code === 131026 ? 'media' : 'alta',
          code: `entrega_${error?.code ?? 'fallida'}`,
          message: `Un mensaje no se pudo entregar: ${describeWhatsAppError(400, JSON.stringify({ error: { code: error?.code, message: error?.message ?? error?.title, error_data: error?.error_data } }))}`,
          businessId: business.id,
        })
      }

      for (const message of messages) {
        const text = await resolveText(message, business)
        if (!text) continue

        // «Escribiendo…» mientras el agente piensa: se siente como una persona.
        if (message.id) void sendWhatsAppTyping(message.id, decryptCredentials(business.credentials))

        // Si falla la generación o el envío, el mensaje del cliente ya quedó
        // guardado en la conversación: se registra el error y se sigue.
        try {
          await handleIncomingMessage(
            {
              business,
              channel: 'whatsapp',
              contactHandle: message.from,
              contactName: contact?.profile?.name ?? message.from,
              text,
              externalId: message.id,
            },
            {
              // Devuelve el wamid del mensaje enviado: se guarda para enlazar sus estados de entrega.
              send: (reply) => sendWhatsAppMessageWithId(message.from, reply, decryptCredentials(business.credentials)),
              defer: after,
            },
          )
        } catch (error) {
          console.error('[webhook whatsapp] no se pudo responder:', error)
          await recordIncident({
            source: 'whatsapp',
            severity: 'alta',
            code: 'respuesta_fallida',
            message: `No se pudo responder un mensaje: ${error instanceof Error ? error.message : 'error desconocido'}`,
            businessId: business.id,
          })
        }
      }
    }
  }
  return outcomes
}

export async function POST(request: NextRequest) {
  // La firma se calcula sobre el cuerpo crudo, así que hay que leerlo como
  // texto y recién después parsearlo.
  const rawBody = await request.text()
  const signature = verifyMetaSignature(rawBody, request.headers.get('x-hub-signature-256'))
  if (!signature.ok) {
    console.error('[webhook whatsapp] rechazado:', signature.reason)
    await recordWebhook(`rechazado: ${signature.reason}`)
    return NextResponse.json({ error: signature.reason }, { status: signature.status })
  }

  let body: WhatsAppWebhookBody
  try {
    body = JSON.parse(rawBody) as WhatsAppWebhookBody
  } catch {
    await recordWebhook('rechazado: cuerpo inválido')
    return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 })
  }

  // Se le contesta a Meta enseguida y el trabajo sigue después: si tarda en
  // recibir el 200, reintenta el webhook. Los reintentos que igual lleguen los
  // descarta el pipeline por el ID del mensaje.
  after(async () => {
    // Se anota aunque el procesamiento falle: justo ese caso es el que hay
    // que poder ver después.
    const outcomes = await processWebhook(body).catch((error) => {
      console.error('[webhook whatsapp] falló el procesamiento:', error)
      return null
    })
    await recordWebhook(outcomes ? 'ok' : 'error al procesar', outcomes ?? [])
  })
  return NextResponse.json({ ok: true })
}
