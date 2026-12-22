import { generateAgentReply } from './agentEngine'
import { appUrl } from './auth'
import { AI_DOWN_REPLY, loadAgentInputs } from './agentPipeline'
import { prisma } from './db'
import { HUMAN_REPLIED_REASON, HUMAN_TOOK_REASON } from './handoffReasons'
import { recordIncident } from './incidents'
import { sendInstagramMessage } from './instagram'
import { emailOwners } from './notifications'
import { bumpPending, listPending, removePending } from './pendingReplies'
import { getMaintenance } from './platform'
import { rateLimit } from './rateLimit'
import { AGENT_MESSAGE_WINDOW, appendMessage, decryptCredentials, getBusiness, getConversation, setAgentPaused } from './store'
import type { Business, Conversation } from './types'
import { getAgentUsage } from './usage'
import { sendWhatsAppMessageWithId } from './whatsapp'

/**
 * Lo que hace el cron de seguimientos (/api/cron/seguimientos) para que ningún cliente quede en
 * visto por una falla pasajera o por una derivación que nadie atendió:
 *
 * 1. Reenvía respuestas que ya estaban listas pero no salieron (Meta caído, tiempo agotado).
 * 2. Reintenta generar la respuesta cuando la IA estaba caída.
 * 3. Si una derivación a humano lleva más de HANDOFF_SLA_MINUTES sin respuesta, le avisa al cliente
 *    que sigue en la fila y le recuerda al dueño por correo.
 * 4. Si una conversación pausada lleva AGENT_AUTO_RESUME_HOURS sin ninguna actividad, vuelve a dejar
 *    atender al agente (antes quedaba pausada para siempre si nadie la reactivaba).
 */

export const HANDOFF_SLA_REPLY =
  'Sigo avisándole al equipo para que te responda personalmente. Apenas alguien lo vea te contesta por aquí; gracias por la paciencia 🙏'

/** Meta corta la ventana de 24 h para escribir libremente; se deja margen. */
const WINDOW_MS = 23 * 60 * 60 * 1000
const MAX_REPLY_ATTEMPTS = 5
const MAX_AI_ATTEMPTS = 3
const AI_RETRY_MAX_AGE_MS = 2 * 60 * 60 * 1000
const MAX_AI_PER_RUN = 8

function minutesFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

export const handoffSlaMinutes = () => minutesFromEnv('HANDOFF_SLA_MINUTES', 15)
export const autoResumeHours = () => minutesFromEnv('AGENT_AUTO_RESUME_HOURS', 12)

async function sendOnChannel(business: Business, conversation: Pick<Conversation, 'channel' | 'contactHandle'>, text: string): Promise<string | undefined> {
  const credentials = decryptCredentials(business.credentials)
  if (conversation.channel === 'whatsapp') return sendWhatsAppMessageWithId(conversation.contactHandle, text, credentials)
  if (conversation.channel === 'instagram') {
    await sendInstagramMessage(conversation.contactHandle, text, credentials)
    return undefined
  }
  throw new Error(`canal sin envío: ${conversation.channel}`)
}

function newestContactMessage(conversation: Conversation) {
  for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
    if (conversation.messages[i].sender === 'contact') return { index: i, message: conversation.messages[i] }
  }
  return null
}

/** 1. Respuestas ya generadas que no salieron. */
export async function retryPendingReplies(now: Date = new Date()): Promise<{ sent: number; dropped: number }> {
  const out = { sent: 0, dropped: 0 }
  for (const item of await listPending('reply')) {
    const age = now.getTime() - new Date(item.queuedAt).getTime()
    if (item.attempts === 0 && age < 60_000) continue
    const drop = async (code?: string) => {
      await removePending(item.key)
      out.dropped += 1
      if (code) {
        await recordIncident({ source: 'whatsapp', severity: 'alta', code, message: 'Una respuesta del agente no se pudo entregar y se descartó.', businessId: item.businessId })
      }
    }
    if (age > WINDOW_MS || item.attempts >= MAX_REPLY_ATTEMPTS) {
      await drop('respuesta_descartada')
      continue
    }
    const conversation = await getConversation(item.conversationId, 8)
    if (!conversation || conversation.agentPaused) {
      await drop()
      continue
    }
    // Si el cliente escribió después, esa respuesta ya quedó vieja: la atiende el flujo de ese mensaje.
    const newest = newestContactMessage(conversation)
    if (newest && new Date(newest.message.timestamp).getTime() > new Date(item.queuedAt).getTime()) {
      await drop()
      continue
    }
    const business = await getBusiness(item.businessId)
    if (!business || !item.text) {
      await drop()
      continue
    }
    try {
      const id = await sendOnChannel(business, conversation, item.text)
      await appendMessage(conversation.id, { sender: 'agent', text: item.text, ...(id ? { externalId: id } : {}) }, AGENT_MESSAGE_WINDOW)
      await removePending(item.key)
      out.sent += 1
    } catch (error) {
      console.error('[recuperación] reenvío falló:', error)
      await bumpPending(item.key, item)
    }
  }
  return out
}

/** 2. Mensajes que quedaron sin respuesta porque la IA estaba caída. */
export async function retryDegradedAi(now: Date = new Date()): Promise<{ replied: number; dropped: number }> {
  const out = { replied: 0, dropped: 0 }
  if ((await getMaintenance()).enabled) return out
  let budget = MAX_AI_PER_RUN
  for (const item of await listPending('ai')) {
    if (budget <= 0) break
    const age = now.getTime() - new Date(item.queuedAt).getTime()
    const drop = async () => {
      await removePending(item.key)
      out.dropped += 1
    }
    if (age > AI_RETRY_MAX_AGE_MS || item.attempts >= MAX_AI_ATTEMPTS) {
      await drop()
      continue
    }
    const conversation = await getConversation(item.conversationId, AGENT_MESSAGE_WINDOW)
    const business = conversation ? await getBusiness(item.businessId) : null
    if (!conversation || !business || conversation.agentPaused) {
      await drop()
      continue
    }
    const newest = newestContactMessage(conversation)
    // Solo se reintenta si ese sigue siendo el último mensaje y después de él solo está nuestro aviso de demora.
    const after = newest ? conversation.messages.slice(newest.index + 1) : []
    if (!newest || newest.message.id !== item.messageId || after.some((m) => !(m.sender === 'agent' && m.text === AI_DOWN_REPLY))) {
      await drop()
      continue
    }
    if ((await getAgentUsage(business.id)).exceeded) {
      await drop()
      continue
    }
    budget -= 1
    try {
      const { knowledge, options } = await loadAgentInputs(business)
      const reply = await generateAgentReply(business.config, knowledge, conversation.messages, {
        ...options,
        toolContext: { business, conversation },
        contactNotes: conversation.notes,
      })
      // Igual que en el flujo normal: antes de enviar, ¿llegó algo nuevo o la tomó una persona?
      const latest = await getConversation(conversation.id, 8)
      if (!latest || latest.agentPaused || newestContactMessage(latest)?.message.id !== item.messageId) {
        await drop()
        continue
      }
      const id = await sendOnChannel(business, conversation, reply)
      await appendMessage(conversation.id, { sender: 'agent', text: reply, ...(id ? { externalId: id } : {}) }, AGENT_MESSAGE_WINDOW)
      await removePending(item.key)
      out.replied += 1
    } catch (error) {
      console.error('[recuperación] reintento de la IA falló:', error)
      await bumpPending(item.key, item)
    }
  }
  return out
}

/** Pausas que puso una persona a mano: alguien ya está encima, no es una derivación en espera. */
const TAKEN_BY_PERSON = [HUMAN_TOOK_REASON, HUMAN_REPLIED_REASON]

interface PausedRow {
  id: string
  handoffReason: string
  agentPausedAt: Date | null
  updatedAt: Date
  messages: Array<{ id: string; sender: string; timestamp: Date }>
}

/**
 * Si un cliente pausado espera a una persona, desde cuándo; null si no espera. `key` identifica la
 * espera, para avisar una sola vez por cada una.
 */
function waitingSince(row: PausedRow): { since: Date; key: string } | null {
  const last = row.messages[0]
  const byLastMessage = last?.sender === 'contact' ? { since: row.updatedAt, key: last.id } : null
  // Pausas anteriores a `agentPausedAt`: se calcula con la última actividad, como antes.
  const pausedAt = row.agentPausedAt
  if (!pausedAt || TAKEN_BY_PERSON.includes(row.handoffReason)) return byLastMessage
  const answered = row.messages.some((m) => m.sender === 'human' && m.timestamp >= pausedAt)
  return answered ? byLastMessage : { since: pausedAt, key: `${row.id}:${pausedAt.getTime()}` }
}

const PAUSED_SELECT = {
  id: true,
  handoffReason: true,
  agentPausedAt: true,
  updatedAt: true,
  messages: { orderBy: { timestamp: 'desc' }, take: 20, select: { id: true, sender: true, timestamp: true } },
} as const

/** 3. Derivaciones a humano que nadie atendió dentro del plazo. */
export async function runHandoffSla(now: Date = new Date()): Promise<{ notified: number }> {
  const out = { notified: 0 }
  const slaMs = handoffSlaMinutes() * 60_000
  if (slaMs <= 0) return out
  const cutoff = new Date(now.getTime() - slaMs)
  const waiting = await prisma.conversation.findMany({
    where: {
      agentPaused: true,
      channel: { in: ['whatsapp', 'instagram'] },
      updatedAt: { gt: new Date(now.getTime() - WINDOW_MS) },
      OR: [{ updatedAt: { lt: cutoff } }, { agentPausedAt: { lt: cutoff } }],
    },
    orderBy: { updatedAt: 'desc' },
    take: 200,
    select: { ...PAUSED_SELECT, businessId: true, channel: true, contactHandle: true, contactName: true },
  })
  for (const conversation of waiting) {
    const wait = waitingSince(conversation)
    if (!wait || wait.since >= cutoff) continue
    if (!(await rateLimit(`handoff-sla:${wait.key}`, 1, 24 * 60 * 60 * 1000)).allowed) continue
    const business = await getBusiness(conversation.businessId)
    if (!business) continue
    try {
      const id = await sendOnChannel(business, conversation as Pick<Conversation, 'channel' | 'contactHandle'>, HANDOFF_SLA_REPLY)
      await appendMessage(conversation.id, { sender: 'agent', text: HANDOFF_SLA_REPLY, ...(id ? { externalId: id } : {}) }, 1)
      const url = `${appUrl()}/panel/${business.id}/conversaciones/${conversation.id}`
      const text = `${conversation.contactName} sigue esperando que una persona le responda (${conversation.handoffReason || 'derivada por el agente'}). Respóndele desde el panel: ${url}`
      await emailOwners(business.id, {
        subject: `Cliente esperando respuesta — ${business.config.businessName}`,
        text,
        html: `<p><b>${escapeHtml(conversation.contactName)}</b> sigue esperando que una persona le responda.</p><p>${escapeHtml(conversation.handoffReason || 'Derivada por el agente.')}</p><p><a href="${url}">Responder desde el panel</a></p>`,
      }).catch((error) => console.error('[recuperación] recordatorio por correo:', error))
      out.notified += 1
    } catch (error) {
      console.error('[recuperación] aviso de espera falló:', error)
    }
  }
  return out
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)
}

/** 4. Pausas sin actividad: el agente vuelve a atender. */
export async function resumeStalePauses(now: Date = new Date()): Promise<number> {
  const hours = autoResumeHours()
  if (hours <= 0) return 0
  const cutoff = new Date(now.getTime() - hours * 60 * 60 * 1000)
  const stale = await prisma.conversation.findMany({
    // Pausar no cambia `updatedAt`: sin mirar la pausa, tomar una conversación vieja la reanudaba al tiro.
    where: { agentPaused: true, updatedAt: { lt: cutoff }, OR: [{ agentPausedAt: null }, { agentPausedAt: { lt: cutoff } }] },
    select: { id: true },
    take: 200,
  })
  for (const { id } of stale) await setAgentPaused(id, false)
  return stale.length
}

/** Clientes derivados que siguen esperando a una persona: lo que el panel muestra como «sin atender». */
export async function countUnattendedHandoffs(businessId: string): Promise<number> {
  const rows = await prisma.conversation.findMany({
    where: { businessId, agentPaused: true, channel: { not: 'simulador' } },
    take: 200,
    select: PAUSED_SELECT,
  })
  return rows.filter((row) => waitingSince(row) !== null).length
}

export interface RecoveryResult {
  resent: number
  aiReplied: number
  waitingNotified: number
  resumed: number
}

export async function runPipelineRecovery(now: Date = new Date()): Promise<RecoveryResult> {
  const safe = async <T>(label: string, task: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await task()
    } catch (error) {
      console.error(`[recuperación] ${label}:`, error)
      return empty
    }
  }
  const replies = await safe('reenvíos', () => retryPendingReplies(now), { sent: 0, dropped: 0 })
  const ai = await safe('IA', () => retryDegradedAi(now), { replied: 0, dropped: 0 })
  const sla = await safe('plazo de derivaciones', () => runHandoffSla(now), { notified: 0 })
  const resumed = await safe('reanudar pausas', () => resumeStalePauses(now), 0)
  return { resent: replies.sent, aiReplied: ai.replied, waitingNotified: sla.notified, resumed }
}
