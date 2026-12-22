import { describeApiError, generateAgentReply } from './agentEngine'
import { expireUnpaidOrders, getSalesSettings } from './payments'
import { describeOrderWindow } from './orderWindow'
import { recordLlmError } from './llmLog'
import { queuePending } from './pendingReplies'
import { listFloors } from './mesasStore'
import { updateContactNotes } from './contactNotes'
import { notifyNewConversation, notifyQuotaReached } from './notifications'
import { getMaintenance } from './platform'
import { rateLimit } from './rateLimit'
import {
  AGENT_MESSAGE_WINDOW,
  appendIncomingMessage,
  appendMessage,
  findOrCreateConversation,
  getConversation,
  listKnowledge,
  listSellableProducts,
  listProfessionals,
  listServices,
} from './store'
import type { Business, Channel, Conversation } from './types'
import { getAgentUsage, QUOTA_REPLY } from './usage'
import { isBusinessPaused, PAUSED_REPLY } from './pausaPlan'

interface IncomingMessage {
  business: Business
  channel: Channel
  contactHandle: string
  contactName: string
  text: string
  /** ID del mensaje en Meta, para no procesar dos veces un reintento del webhook. */
  externalId?: string
}

interface PipelineDeps {
  /**
   * Manda la respuesta por el canal (WhatsApp, Instagram). Si el canal devuelve el ID del mensaje
   * enviado (el wamid de WhatsApp), se guarda para enlazar después los estados de entrega.
   */
  send: (text: string) => Promise<string | void>
  /**
   * Corre trabajo que no tiene que demorar la respuesta al cliente (la ficha
   * del contacto, el mail al dueño). En los webhooks es `after()` de Next;
   * por defecto se espera en el momento.
   */
  defer?: (task: () => Promise<void>) => void
  /** Ver AGENT_DEBOUNCE_MS. */
  debounceMs?: number
}

export type IncomingResult =
  | { status: 'duplicate' }
  | { status: 'paused'; conversation: Conversation }
  | { status: 'superseded'; conversation: Conversation }
  | { status: 'quota'; conversation: Conversation }
  | { status: 'limited'; conversation: Conversation }
  | { status: 'maintenance'; conversation: Conversation }
  | { status: 'degraded'; conversation: Conversation }
  | { status: 'replied'; conversation: Conversation; reply: string }

/**
 * Por WhatsApp la gente escribe en ráfagas: "hola", "quería saber", "cuánto
 * sale el semi". Sin esperar un poco, el agente contesta tres veces por
 * separado. Se espera este tiempo y, si mientras tanto entró otro mensaje, se
 * deja que conteste la ejecución de ese último (que ve toda la ráfaga).
 */
function defaultDebounceMs(): number {
  const configured = Number(process.env.AGENT_DEBOUNCE_MS)
  return Number.isFinite(configured) && configured >= 0 ? configured : 1200
}

/** Lo que se le dice a quien escribe sin parar (una persona apurada o un bot en bucle): una vez por ventana. */
export const RATE_LIMIT_REPLY = 'Recibí varios mensajes tuyos seguidos. Dame unos minutos y te respondo con calma 🙏'

/**
 * Cuando la IA no puede contestar (caída del proveedor, sin saldo): no es un mantenimiento
 * anunciado, es una falla. El mensaje se reintenta solo desde el cron (lib/pipelineRecovery.ts).
 */
export const AI_DOWN_REPLY = 'Estamos con una demora técnica para responderte. Tu mensaje quedó recibido y apenas se resuelva te contestamos por aquí 🙏'

/** Mensajes por contacto antes de frenar: cada uno que llega a la IA le cuesta plata a la plataforma. */
function contactLimit(): number {
  const configured = Number(process.env.AGENT_CONTACT_LIMIT)
  return Number.isFinite(configured) && configured > 0 ? configured : 20
}
const CONTACT_WINDOW_MS = 10 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

function lastContactMessageId(conversation: Conversation): string | undefined {
  for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
    if (conversation.messages[i].sender === 'contact') return conversation.messages[i].id
  }
  return undefined
}

/**
 * Todo lo que el agente necesita saber del negocio para responder. Lo usan
 * WhatsApp/Instagram y el simulador del panel: así lo que el dueño prueba es
 * exactamente lo que va a ver su cliente (mesas, equipo, cobros, horario de pedidos).
 */
export async function loadAgentInputs(business: Business) {
  // Antes de leer el catálogo: los pedidos vencidos sin pago devuelven su stock.
  await expireUnpaidOrders(business.id).catch((error) => console.error('[pipeline] vencer pedidos impagos:', error))
  const [knowledge, services, products, floors, team, sales] = await Promise.all([
    listKnowledge(business.id),
    listServices(business.id),
    listSellableProducts(business.id),
    listFloors(business.id),
    listProfessionals(business.id),
    getSalesSettings(business.id),
  ])
  return {
    knowledge,
    options: {
      services,
      products,
      floors,
      team,
      paymentsEnabled: sales.paymentsEnabled,
      orderWindow: describeOrderWindow(business.hours, sales),
    },
  }
}

/**
 * Registra el mensaje entrante y, si corresponde, genera la respuesta del
 * agente, la manda por el canal y la guarda. El envío lo hace quien llama
 * (`deps.send`), para no acoplar el pipeline a WhatsApp/Instagram.
 */
export async function handleIncomingMessage(
  input: IncomingMessage,
  deps: PipelineDeps,
): Promise<IncomingResult> {
  const { business } = input
  const inline: Promise<void>[] = []
  const defer = deps.defer ?? ((task) => void inline.push(task()))
  const debounceMs = deps.debounceMs ?? defaultDebounceMs()

  const { conversation: found, created } = await findOrCreateConversation(
    {
      businessId: business.id,
      channel: input.channel,
      contactName: input.contactName,
      contactHandle: input.contactHandle,
    },
    AGENT_MESSAGE_WINDOW,
  )

  const saved = await appendIncomingMessage(found.id, input.text, input.externalId, AGENT_MESSAGE_WINDOW)
  if (!saved) return { status: 'duplicate' }
  let conversation = saved.conversation

  // Una persona tomó la conversación: el mensaje queda guardado para que lo
  // vea en el panel, pero el agente no se mete.
  if (conversation.agentPaused) return { status: 'paused', conversation }

  // Tope por contacto, antes de gastar nada en la IA: quien escribe sin parar (o un bot en bucle con
  // otro bot) no puede agotar el cupo del negocio ni la clave de IA compartida. Se le avisa una vez.
  const contactKey = `${business.id}:${input.channel}:${input.contactHandle}`
  const perWindow = await rateLimit(`contact:${contactKey}`, contactLimit(), CONTACT_WINDOW_MS)
  const perHour = perWindow.allowed ? await rateLimit(`contact-hour:${contactKey}`, contactLimit() * 3, HOUR_MS) : perWindow
  if (!perWindow.allowed || !perHour.allowed) {
    const notice = await rateLimit(`contact-notice:${contactKey}`, 1, CONTACT_WINDOW_MS)
    if (notice.allowed) {
      const id = await deps.send(RATE_LIMIT_REPLY)
      conversation = await appendMessage(conversation.id, { sender: 'agent', text: RATE_LIMIT_REPLY, ...(id ? { externalId: id } : {}) }, AGENT_MESSAGE_WINDOW)
    }
    return { status: 'limited', conversation }
  }

  if (debounceMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, debounceMs))
    conversation = (await getConversation(conversation.id, AGENT_MESSAGE_WINDOW)) ?? conversation
    if (conversation.agentPaused) return { status: 'paused', conversation }
    if (lastContactMessageId(conversation) !== saved.messageId) {
      return { status: 'superseded', conversation }
    }
  }

  /**
   * Le manda al cliente un texto fijo, sin llamar a la IA, salvo que sea el
   * mismo que ya recibió como último mensaje nuestro: no se repite en cada
   * mensaje que escriba mientras tanto.
   */
  async function sendCanned(text: string): Promise<void> {
    const lastFromUs = [...conversation.messages].reverse().find((m) => m.sender !== 'contact')
    if (lastFromUs?.text === text) return
    const id = await deps.send(text)
    conversation = await appendMessage(conversation.id, { sender: 'agent', text, ...(id ? { externalId: id } : {}) }, AGENT_MESSAGE_WINDOW)
  }

  // Modo mantenimiento (lo prende el dueño de la plataforma): el agente no
  // responde en ninguna empresa. Los mensajes se guardan igual y el cliente no
  // queda en visto: recibe el aviso de mantenimiento.
  const maintenance = await getMaintenance()
  if (maintenance.enabled) {
    await sendCanned(maintenance.message)
    return { status: 'maintenance', conversation }
  }

  // Cupo mensual de la empresa: si se agotó, no se llama a la IA (cuesta plata
  // de la plataforma). Al cliente no se lo deja en visto: recibe un aviso de
  // que una persona lo va a contestar, una sola vez, y el dueño recibe un mail.
  // Plan en pausa (temporada baja): no se llama a la IA. Quien escribe recibe un
  // aviso como mucho una vez al día por conversación; el equipo contesta desde el panel.
  if (await isBusinessPaused(business.id)) {
    const notice = await rateLimit(`paused:${conversation.id}`, 1, 24 * 60 * 60 * 1000)
    if (notice.allowed) await sendCanned(PAUSED_REPLY)
    await Promise.all(inline)
    return { status: 'paused', conversation }
  }

  const usage = await getAgentUsage(business.id)
  if (usage.exceeded) {
    await sendCanned(QUOTA_REPLY)
    const firstTime = await rateLimit(`quota:${business.id}:${usage.month}`, 1, 32 * 24 * 60 * 60 * 1000)
    if (firstTime.allowed) {
      defer(async () => {
        await notifyQuotaReached(business, usage).catch((error) => {
          console.error('[pipeline] no se pudo avisar que se agotó el cupo:', error)
        })
      })
    }
    await Promise.all(inline)
    return { status: 'quota', conversation }
  }

  const { knowledge, options } = await loadAgentInputs(business)
  let reply: string
  try {
    reply = await generateAgentReply(business.config, knowledge, conversation.messages, {
      ...options,
      toolContext: { business, conversation },
      contactNotes: conversation.notes,
    })
  } catch (error) {
    // La IA falló (caída del proveedor, sin saldo, límite de uso…). Antes el
    // cliente se quedaba sin respuesta; ahora recibe un aviso propio de demora
    // (no el de mantenimiento: no es lo que pasó), el error queda en los logs
    // para quien administra la plataforma y el cron reintenta generar la respuesta.
    console.error('[pipeline] falló la IA, se responde con el mensaje de contingencia:', error)
    await recordLlmError(business.id, error, describeApiError(error))
    await queuePending('ai', { businessId: business.id, conversationId: conversation.id, messageId: saved.messageId })
    await sendCanned(AI_DOWN_REPLY)
    return { status: 'degraded', conversation }
  }

  // Después de los 5-20 s de la IA pueden haber pasado cosas: otro mensaje del cliente (esta respuesta
  // ya quedó vieja y contesta la ejecución de ese último: sin esto salían dos respuestas) o una persona
  // que tomó la conversación (el agente no puede escribirle encima).
  const latest = await getConversation(conversation.id, 8)
  if (latest) {
    if (latest.agentPaused) return { status: 'paused', conversation: latest }
    const newest = lastContactMessageId(latest)
    if (newest && newest !== saved.messageId) return { status: 'superseded', conversation: latest }
  }

  // Se guarda recién cuando salió: si el envío falla, en el panel no tiene
  // que figurar como contestado. La respuesta ya pagada no se pierde: queda
  // en la cola de pendientes y el cron la reintenta (dentro de la ventana de 24 h).
  let sentId: string | void
  try {
    sentId = await deps.send(reply)
  } catch (error) {
    await queuePending('reply', { businessId: business.id, conversationId: conversation.id, text: reply })
    throw error
  }
  conversation = await appendMessage(conversation.id, { sender: 'agent', text: reply, ...(sentId ? { externalId: sentId } : {}) }, AGENT_MESSAGE_WINDOW)

  const answered = conversation
  defer(async () => {
    await updateContactNotes(answered)
    if (created) {
      await notifyNewConversation(business, answered).catch((error) => {
        console.error('[pipeline] no se pudo avisar la conversación nueva:', error)
      })
    }
  })

  await Promise.all(inline)
  return { status: 'replied', conversation, reply }
}
