import { prisma } from './db'
import { getProvider } from './llm'
import { sendTemplateFor } from './plantillas'
import { sendInstagramMessage } from './instagram'
import { appendMessage, decryptCredentials, getBusiness } from './store'
import { businessNow } from './timezone'
import { toChatText } from './voseo'
import { sendWhatsAppMessage } from './whatsapp'
import type { Business } from './types'

/**
 * Seguimiento automático: lo que hace que un agente venda más que uno que
 * solo contesta. Tres casos, todos dentro de la ventana de 24 h que Meta da
 * para escribirle libremente a alguien que escribió (fuera de ella solo se
 * pueden mandar plantillas aprobadas, y eso no se hace acá):
 *
 * 1. Pedido sin pagar ("carrito abandonado"): un recordatorio antes de que se
 *    libere, con el link de pago.
 * 2. Hora agendada: un recordatorio entre 24 h y 2 h antes.
 * 3. Interesado que no cerró: preguntó, el agente le contestó y no volvió.
 *    Pasado el tiempo de espera del negocio, el agente lo retoma con UN
 *    mensaje que habla de lo que preguntó (y el incentivo, si el negocio lo
 *    cargó). Uno por cada vez que el cliente escribe: nunca insiste.
 *
 * Lo corre /api/cron/seguimientos cada 10 minutos.
 */

/** Meta corta la ventana a las 24 h; se deja margen para que no falle el envío. */
export const WINDOW_MS = 23 * 60 * 60 * 1000
/** Mensajes de venta solo en horario decente (hora del negocio). */
const QUIET_START = '09:00'
const QUIET_END = '21:30'
/** Tope por corrida: cada retomada llama al modelo, y la función tiene tiempo limitado. */
const MAX_LLM_PER_RUN = 12

export const FOLLOW_UP_DELAY_OPTIONS = [30, 60, 120, 180, 240, 360, 720] as const

export interface FollowUpSettings {
  followUpsEnabled: boolean
  followUpDelayMinutes: number
  followUpOffer: string
  appointmentRemindersEnabled: boolean
}

export async function getFollowUpSettings(businessId: string): Promise<FollowUpSettings | null> {
  return prisma.business.findUnique({
    where: { id: businessId },
    select: { followUpsEnabled: true, followUpDelayMinutes: true, followUpOffer: true, appointmentRemindersEnabled: true },
  })
}

export async function saveFollowUpSettings(businessId: string, input: Partial<FollowUpSettings>): Promise<FollowUpSettings> {
  return prisma.business.update({
    where: { id: businessId },
    data: {
      ...input,
      ...(input.followUpOffer !== undefined ? { followUpOffer: input.followUpOffer.trim() } : {}),
    },
    select: { followUpsEnabled: true, followUpDelayMinutes: true, followUpOffer: true, appointmentRemindersEnabled: true },
  })
}

export function inSendingHours(now: Date): boolean {
  const { time } = businessNow(now)
  return time >= QUIET_START && time < QUIET_END
}

/** Minutos desde "ahora" (hora local del negocio) hasta una fecha local "YYYY-MM-DDTHH:mm". */
export function minutesUntilLocal(startsAt: string, now: Date): number {
  const { date, time } = businessNow(now)
  return (Date.parse(`${startsAt.slice(0, 16)}:00Z`) - Date.parse(`${date}T${time}:00Z`)) / 60000
}

export function formatClp(n: number): string {
  return '$' + n.toLocaleString('es-CL')
}

function localTime(at: Date): string {
  return businessNow(at).time
}

async function send(business: Business, channel: string, to: string, text: string): Promise<void> {
  const credentials = decryptCredentials(business.credentials)
  if (channel === 'whatsapp') await sendWhatsAppMessage(to, text, credentials)
  else if (channel === 'instagram') await sendInstagramMessage(to, text, credentials)
  else throw new Error(`canal sin envío: ${channel}`)
}

/** Último mensaje del cliente en la conversación (o null). */
async function lastContactAt(conversationId: string): Promise<Date | null> {
  const row = await prisma.message.findFirst({
    where: { conversationId, sender: 'contact' },
    orderBy: { timestamp: 'desc' },
    select: { timestamp: true },
  })
  return row?.timestamp ?? null
}

export interface FollowUpRunResult {
  payments: number
  appointments: number
  interested: number
  skipped: number
  errors: number
}

export async function runFollowUps(now: Date = new Date()): Promise<FollowUpRunResult> {
  const result: FollowUpRunResult = { payments: 0, appointments: 0, interested: 0, skipped: 0, errors: 0 }
  if (!inSendingHours(now)) return result

  const businesses = await prisma.business.findMany({
    where: { OR: [{ followUpsEnabled: true }, { appointmentRemindersEnabled: true }] },
    select: { id: true, followUpsEnabled: true, followUpDelayMinutes: true, followUpOffer: true, appointmentRemindersEnabled: true },
  })

  let llmBudget = MAX_LLM_PER_RUN
  for (const settings of businesses) {
    const business = await getBusiness(settings.id)
    if (!business) continue
    try {
      if (settings.followUpsEnabled) await remindUnpaidOrders(business, now, result)
      if (settings.appointmentRemindersEnabled) await remindAppointments(business, now, result)
      if (settings.followUpsEnabled && llmBudget > 0) {
        llmBudget -= await followUpInterested(business, settings, now, result, llmBudget)
      }
    } catch (error) {
      result.errors++
      console.error('[seguimiento] negocio', business.id, error)
    }
  }
  return result
}

// --- 1. Pedido sin pagar ---

export function unpaidOrderText(order: { total: number; paymentLink: string | null; paymentDeadline: Date | null }): string {
  const until = order.paymentDeadline ? ` hasta las ${localTime(order.paymentDeadline)}` : ''
  const how = order.paymentLink
    ? `Puedes pagarlo aquí: ${order.paymentLink}`
    : 'Cuando hagas la transferencia, mándame el comprobante por aquí y lo confirmo de inmediato.'
  return `¡Hola! Tu pedido de ${formatClp(order.total)} sigue guardado${until} 🙌 ${how}`
}

async function remindUnpaidOrders(business: Business, now: Date, result: FollowUpRunResult): Promise<void> {
  const orders = await prisma.order.findMany({
    where: {
      businessId: business.id,
      status: 'pendiente',
      paymentStatus: 'esperando',
      paymentReminderAt: null,
      conversationId: { not: null },
      createdAt: { lt: new Date(now.getTime() - 15 * 60 * 1000), gt: new Date(now.getTime() - WINDOW_MS) },
      OR: [{ paymentDeadline: null }, { paymentDeadline: { gt: new Date(now.getTime() + 5 * 60 * 1000) } }],
    },
    take: 20,
  })
  for (const order of orders) {
    const conversation = await prisma.conversation.findUnique({ where: { id: order.conversationId! } })
    if (!conversation || conversation.agentPaused) continue
    // Si el cliente escribió después del pedido, la conversación sigue viva: no se interrumpe.
    const last = await lastContactAt(conversation.id)
    if (!last || now.getTime() - last.getTime() > WINDOW_MS || last > order.createdAt) {
      result.skipped++
      continue
    }
    const claimed = await prisma.order.updateMany({
      where: { id: order.id, paymentReminderAt: null, paymentStatus: 'esperando' },
      data: { paymentReminderAt: now },
    })
    if (claimed.count === 0) continue
    const text = unpaidOrderText(order)
    try {
      await send(business, conversation.channel, conversation.contactHandle, text)
      await appendMessage(conversation.id, { sender: 'agent', text })
      result.payments++
    } catch (error) {
      result.errors++
      console.error('[seguimiento] recordatorio de pago', order.id, error)
    }
  }
}

// --- 2. Hora agendada ---

/** "hoy a las 17:30" / "mañana a las 11:00" / "el viernes 19 a las 11:00". */
export function whenLabel(startsAt: string, today: string): string {
  const [date, time] = startsAt.slice(0, 16).split('T')
  if (date === today) return `hoy a las ${time}`
  const tomorrow = new Date(`${today}T12:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  if (date === tomorrow.toISOString().slice(0, 10)) return `mañana a las ${time}`
  const d = new Date(`${date}T12:00:00Z`)
  const dia = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][d.getUTCDay()]
  return `el ${dia} ${d.getUTCDate()} a las ${time}`
}

export function appointmentReminderText(a: { serviceName: string; startsAt: string; professionalName: string | null }, today: string): string {
  const [date, time] = a.startsAt.slice(0, 16).split('T')
  const when = date === today ? `hoy a las ${time}` : `mañana a las ${time}`
  const who = a.professionalName ? ` con ${a.professionalName}` : ''
  return `¡Hola! Te recuerdo tu hora de ${a.serviceName}${who} ${when} 😊 ¿Me confirmas que vienes? Si necesitas cambiarla, dime y la reagendamos.`
}

async function remindAppointments(business: Business, now: Date, result: FollowUpRunResult): Promise<void> {
  const today = businessNow(now).date
  const in2days = businessNow(new Date(now.getTime() + 48 * 60 * 60 * 1000)).date
  const appointments = await prisma.appointment.findMany({
    where: { businessId: business.id, status: 'confirmado', reminderSentAt: null, startsAt: { gte: today, lt: in2days } },
    take: 30,
  })
  for (const a of appointments) {
    const minutes = minutesUntilLocal(a.startsAt, now)
    if (minutes > 24 * 60 || minutes < 120) continue
    const conversation = a.conversationId
      ? await prisma.conversation.findUnique({ where: { id: a.conversationId } })
      : await prisma.conversation.findFirst({ where: { businessId: business.id, contactHandle: a.contactHandle } })
    const last = conversation ? await lastContactAt(conversation.id) : null
    const insideWindow = Boolean(last && now.getTime() - last.getTime() <= WINDOW_MS)
    // Fuera de la ventana de 24 h, Meta solo deja escribir con una plantilla
    // aprobada. La mayoría de las horas se agendan con días de anticipación,
    // así que sin plantilla el recordatorio nunca saldría.
    const handle = conversation?.contactHandle ?? a.contactHandle
    const channel = conversation?.channel ?? 'whatsapp'
    if (!insideWindow && channel !== 'whatsapp') {
      result.skipped++
      continue
    }
    const claimed = await prisma.appointment.updateMany({
      where: { id: a.id, reminderSentAt: null },
      data: { reminderSentAt: now },
    })
    if (claimed.count === 0) continue
    const text = appointmentReminderText(a, today)
    try {
      if (insideWindow) {
        await send(business, channel, handle, text)
      } else {
        const when = whenLabel(a.startsAt, today)
        const out = await sendTemplateFor(business, 'recordatorio', handle, [a.contactName, a.serviceName, when])
        if (!out.sent) {
          // Se deja la marca puesta igual: no sirve reintentar cada 10 minutos
          // lo que falta configurar una vez.
          result.skipped++
          console.warn('[seguimiento] recordatorio sin plantilla:', out.detail)
          continue
        }
      }
      if (conversation) await appendMessage(conversation.id, { sender: 'agent', text })
      result.appointments++
    } catch (error) {
      result.errors++
      console.error('[seguimiento] recordatorio de hora', a.id, error)
    }
  }
}

// --- 3. Interesado que no cerró ---

export const NO_FOLLOW_UP = 'NO'

export function followUpSystemPrompt(business: Business, offer: string, featured: string[]): string {
  const c = business.config
  return [
    `Eres ${c.agentName}, de ${c.businessName} (${c.industry}), en Chile. Hablas por WhatsApp con un cliente que preguntó, recibió respuesta y no volvió a escribir.`,
    'Decide si corresponde retomarlo con UN mensaje de seguimiento.',
    `Responde exactamente "${NO_FOLLOW_UP}" (sin nada más) si: el cliente se despidió o dijo que no le interesa, ya compró o agendó, se quejó o está molesto, la conversación quedó cerrada, o el último mensaje del agente ya era una despedida o no dejaba nada pendiente.`,
    'Si corresponde, escribe solo el mensaje, listo para enviar:',
    '- Máximo 2 frases cortas, cálido y natural, español de Chile con "tú" (nunca voseo argentino).',
    '- Retoma lo concreto que preguntó (el producto, servicio o fecha) y ofrece ayudar a cerrarlo con una pregunta fácil de contestar.',
    '- No repitas la respuesta anterior ni pegues listas o precios que ya se dieron.',
    '- Nada de presión ni urgencia falsa. No digas que eres un recordatorio automático.',
    offer
      ? `- Puedes ofrecer este incentivo, tal cual, sin cambiarlo ni agrandarlo: ${offer}`
      : '- NO ofrezcas descuentos, regalos ni promociones: este negocio no autorizó ninguno.',
    featured.length ? `- Si viene al caso, puedes nombrar las ofertas del día: ${featured.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/** Lo que devuelve el modelo → mensaje a enviar, o null si decidió no retomar. */
export function parseFollowUp(text: string): string | null {
  const clean = text.trim().replace(/^["“]|["”]$/g, '').trim()
  if (!clean || /^no\.?$/i.test(clean) || clean.length > 600) return null
  return toChatText(clean)
}

async function followUpInterested(
  business: Business,
  settings: { followUpDelayMinutes: number; followUpOffer: string },
  now: Date,
  result: FollowUpRunResult,
  budget: number,
): Promise<number> {
  const delayMs = settings.followUpDelayMinutes * 60 * 1000
  const candidates = await prisma.conversation.findMany({
    where: {
      businessId: business.id,
      agentPaused: false,
      status: { not: 'cerrada' },
      channel: { in: ['whatsapp', 'instagram'] },
      updatedAt: { lt: new Date(now.getTime() - delayMs), gt: new Date(now.getTime() - WINDOW_MS) },
    },
    include: { messages: { orderBy: { timestamp: 'desc' }, take: 16 } },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  })

  let featured: string[] | null = null
  let used = 0
  for (const conv of candidates) {
    if (used >= budget) break
    const history = [...conv.messages].reverse()
    const lastMsg = history[history.length - 1]
    const lastContact = [...history].reverse().find((m) => m.sender === 'contact')
    if (!lastMsg || lastMsg.sender !== 'agent' || !lastContact) continue
    if (now.getTime() - lastContact.timestamp.getTime() > WINDOW_MS) continue
    if (now.getTime() - lastMsg.timestamp.getTime() < delayMs) continue
    if (conv.lastFollowUpAt && conv.lastFollowUpAt > lastContact.timestamp) continue
    // Ya compró o agendó después de su último mensaje: no hay nada que retomar.
    const [orders, appts] = await Promise.all([
      prisma.order.count({ where: { conversationId: conv.id, createdAt: { gte: lastContact.timestamp } } }),
      prisma.appointment.count({ where: { conversationId: conv.id, createdAt: { gte: lastContact.timestamp } } }),
    ])
    if (orders + appts > 0) continue

    // Se marca antes de llamar al modelo: si dos corridas se cruzan, solo una sigue.
    const claimed = await prisma.conversation.updateMany({
      where: { id: conv.id, OR: [{ lastFollowUpAt: null }, { lastFollowUpAt: { lt: lastContact.timestamp } }] },
      data: { lastFollowUpAt: now },
    })
    if (claimed.count === 0) continue
    used++

    if (featured === null) {
      const rows = await prisma.product.findMany({
        where: { businessId: business.id, featured: true },
        select: { name: true },
        take: 5,
      })
      featured = rows.map((r) => r.name)
    }

    try {
      const completion = await getProvider().complete({
        system: followUpSystemPrompt(business, settings.followUpOffer, featured),
        maxTokens: 400,
        effort: 'low',
        messages: [
          {
            role: 'user',
            text:
              'Conversación (más antigua primero):\n' +
              history.map((m) => `${m.sender === 'contact' ? 'Cliente' : 'Negocio'}: ${m.text}`).join('\n') +
              '\n\n¿Mensaje de seguimiento o NO?',
          },
        ],
      })
      const text = completion.incomplete ? null : parseFollowUp(completion.text)
      if (!text) {
        result.skipped++
        continue
      }
      await send(business, conv.channel, conv.contactHandle, text)
      await appendMessage(conv.id, { sender: 'agent', text })
      result.interested++
    } catch (error) {
      result.errors++
      console.error('[seguimiento] retomar', conv.id, error)
    }
  }
  return used
}
