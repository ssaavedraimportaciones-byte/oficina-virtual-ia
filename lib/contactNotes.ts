import { generateContactNotes } from './agentEngine'
import { prisma } from './db'
import { setConversationNotes } from './store'
import type { Conversation } from './types'

/** Cada cuántos mensajes del cliente se vuelve a actualizar la ficha (la primera vez, siempre). */
export const NOTES_EVERY_N_MESSAGES = 4

/**
 * ¿Toca actualizar la ficha? Cada actualización es una llamada más al modelo por mensaje: con la
 * ficha vacía se arma de inmediato y después se rehace cada NOTES_EVERY_N_MESSAGES mensajes del cliente.
 */
export function notesDue(existingNotes: string, contactMessageCount: number): boolean {
  if (!existingNotes.trim()) return contactMessageCount > 0
  return contactMessageCount > 0 && contactMessageCount % NOTES_EVERY_N_MESSAGES === 0
}

/**
 * Actualiza la ficha del contacto en base a la conversación. Es best-effort:
 * si Claude falla acá, no debe tirar abajo el envío de la respuesta principal
 * al cliente, así que cualquier error se ignora y se devuelve la conversación
 * tal cual estaba.
 */
export async function updateContactNotes(conversation: Conversation, opts: { force?: boolean } = {}): Promise<Conversation> {
  try {
    if (!opts.force) {
      const count = await prisma.message.count({ where: { conversationId: conversation.id, sender: 'contact' } })
      if (!notesDue(conversation.notes, count)) return conversation
    }
    const notes = await generateContactNotes(conversation.messages, conversation.notes)
    if (notes === conversation.notes) return conversation
    return await setConversationNotes(conversation.id, notes)
  } catch {
    return conversation
  }
}
