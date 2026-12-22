import { prisma } from './db'
import { addKnowledgeEntry } from './store'
import type { UnansweredQuestion } from './types'

/**
 * «Lo que no supe responder»: las preguntas que el agente no pudo contestar con la información
 * cargada. El dueño las responde una vez y la respuesta pasa a la base de conocimiento. El agente
 * solo anota la pregunta: nada entra al conocimiento sin que una persona lo apruebe.
 */

/** Tope de pendientes por negocio: que alguien no pueda llenar la bandeja a punta de mensajes. */
export const MAX_PENDING_QUESTIONS = 200
const MAX_TEXT = 300
const SIMILAR = 0.8

const STOPWORDS = new Set(
  'a al algo buenas con cual cuales cuando de del dias el ella en es esta estan este hay hola la las lo los me mi muy o para pero por porque que se si son su sus tardes te tienen tiene tu un una unas unos usted ustedes y ya'.split(' '),
)

const clip = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)

function words(question: string): Set<string> {
  const all = question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  const useful = all.filter((w) => !STOPWORDS.has(w))
  return new Set(useful.length > 0 ? useful : all)
}

/** Casi la misma pregunta: iguales salvo tildes, signos, orden y palabras de relleno. */
export function isSameQuestion(a: string, b: string): boolean {
  const left = words(a)
  const right = words(b)
  if (left.size === 0 || right.size === 0) return false
  const shared = [...left].filter((w) => right.has(w)).length
  return shared / (left.size + right.size - shared) >= SIMILAR
}

export async function recordUnanswered(input: {
  businessId: string
  conversationId: string | null
  question: string
  context?: string
}): Promise<'nueva' | 'repetida' | 'ignorada'> {
  const question = clip(input.question)
  if (question.length < 3) return 'ignorada'
  // Las descartadas también cuentan: si el dueño ya dijo que no importa, no se le vuelve a preguntar.
  const known = await prisma.unansweredQuestion.findMany({
    where: { businessId: input.businessId, status: { in: ['pendiente', 'descartada'] } },
    orderBy: { createdAt: 'desc' },
    take: MAX_PENDING_QUESTIONS * 2,
    select: { id: true, question: true, status: true },
  })
  const same = known.filter((k) => isSameQuestion(k.question, question))
  const pending = same.find((k) => k.status === 'pendiente')
  if (pending) {
    await prisma.unansweredQuestion.update({ where: { id: pending.id }, data: { timesAsked: { increment: 1 } } })
    return 'repetida'
  }
  if (same.length > 0) return 'ignorada'
  if ((await countPendingQuestions(input.businessId)) >= MAX_PENDING_QUESTIONS) return 'ignorada'
  await prisma.unansweredQuestion.create({
    data: {
      businessId: input.businessId,
      conversationId: input.conversationId,
      question,
      context: clip(input.context ?? ''),
    },
  })
  return 'nueva'
}

export async function countPendingQuestions(businessId: string): Promise<number> {
  return prisma.unansweredQuestion.count({ where: { businessId, status: 'pendiente' } })
}

export async function listPendingQuestions(businessId: string): Promise<UnansweredQuestion[]> {
  const rows = await prisma.unansweredQuestion.findMany({
    where: { businessId, status: 'pendiente' },
    orderBy: [{ timesAsked: 'desc' }, { createdAt: 'desc' }],
    take: MAX_PENDING_QUESTIONS,
  })
  return rows.map((r) => ({
    id: r.id,
    conversationId: r.conversationId,
    question: r.question,
    context: r.context,
    timesAsked: r.timesAsked,
    createdAt: r.createdAt.toISOString(),
  }))
}

/**
 * Guarda la respuesta del dueño y la agrega al conocimiento. Devuelve false si la pregunta no es de
 * este negocio o ya no está pendiente (un doble clic no crea dos entradas).
 */
export async function answerQuestion(businessId: string, id: string, question: string, answer: string): Promise<boolean> {
  const claimed = await prisma.unansweredQuestion.updateMany({
    where: { id, businessId, status: 'pendiente' },
    data: { status: 'respondida', question, answer, answeredAt: new Date() },
  })
  if (claimed.count === 0) return false
  try {
    await addKnowledgeEntry({ businessId, title: question, content: answer, sourceType: 'manual', sourceUrl: null })
  } catch (error) {
    await prisma.unansweredQuestion.updateMany({ where: { id, businessId }, data: { status: 'pendiente', answeredAt: null } })
    throw error
  }
  return true
}

export async function discardQuestion(businessId: string, id: string): Promise<boolean> {
  const { count } = await prisma.unansweredQuestion.updateMany({
    where: { id, businessId, status: 'pendiente' },
    data: { status: 'descartada', answeredAt: new Date() },
  })
  return count > 0
}
