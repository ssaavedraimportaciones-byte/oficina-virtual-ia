import { prisma } from './db'

/**
 * Cola de respuestas que no salieron, sin tabla propia (se guarda en `PlatformSetting`, una fila
 * por conversación). Dos casos, los dos para que el cliente no quede en visto por una falla pasajera:
 *
 * - `reply`: la IA ya contestó pero el envío falló (Meta caído, timeout). Se reintenta el mismo texto.
 * - `ai`: la IA no pudo contestar (caída del proveedor). Se reintenta generar la respuesta.
 *
 * Lo reintenta el cron de seguimientos (lib/pipelineRecovery.ts). Si algún día se quiere consultar o
 * medir la cola, conviene una tabla real: ver docs/auditoria/pendientes-migracion.md.
 */

export type PendingKind = 'reply' | 'ai'

const PREFIX: Record<PendingKind, string> = { reply: 'pending_reply:', ai: 'pending_ai:' }

export interface PendingItem {
  businessId: string
  conversationId: string
  /** Solo `reply`: el texto que ya se generó. */
  text?: string
  /** Solo `ai`: el mensaje del cliente que quedó sin contestar. */
  messageId?: string
  queuedAt: string
  attempts: number
}

function keyOf(kind: PendingKind, conversationId: string): string {
  return `${PREFIX[kind]}${conversationId}`
}

/** Nunca lanza: anotar un pendiente no puede romper el flujo que ya está fallando. */
export async function queuePending(kind: PendingKind, item: Omit<PendingItem, 'queuedAt' | 'attempts'>): Promise<void> {
  try {
    const key = keyOf(kind, item.conversationId)
    const value = JSON.stringify({ ...item, queuedAt: new Date().toISOString(), attempts: 0 } satisfies PendingItem)
    await prisma.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } })
  } catch (error) {
    console.error('[pendientes] no se pudo guardar:', error)
  }
}

export async function listPending(kind: PendingKind, take = 25): Promise<Array<PendingItem & { key: string }>> {
  const rows = await prisma.platformSetting.findMany({
    where: { key: { startsWith: PREFIX[kind] } },
    orderBy: { updatedAt: 'asc' },
    take,
  })
  const out: Array<PendingItem & { key: string }> = []
  for (const row of rows) {
    try {
      out.push({ ...(JSON.parse(row.value) as PendingItem), key: row.key })
    } catch {
      await prisma.platformSetting.delete({ where: { key: row.key } }).catch(() => {})
    }
  }
  return out
}

export async function bumpPending(key: string, item: PendingItem): Promise<void> {
  const value = JSON.stringify({ ...item, attempts: item.attempts + 1 })
  await prisma.platformSetting.update({ where: { key }, data: { value } }).catch(() => {})
}

export async function removePending(key: string): Promise<void> {
  await prisma.platformSetting.delete({ where: { key } }).catch(() => {})
}

/** Quita lo pendiente de una conversación (p. ej. cuando una persona la tomó). */
export async function clearPending(conversationId: string): Promise<void> {
  await prisma.platformSetting.deleteMany({ where: { key: { in: [keyOf('reply', conversationId), keyOf('ai', conversationId)] } } })
}
