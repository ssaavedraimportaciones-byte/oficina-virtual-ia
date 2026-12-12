import { getProvider } from './llm'
import { addKnowledgeEntry, listKnowledge, refreshKnowledgeEntry } from './store'
import type { AgentConfig, KnowledgeEntry } from './types'

/**
 * Editar con IA: el dueño corrige al agente hablándole, como le hablaría a un
 * empleado ("cuando pregunten por el corte, di que son $12.000, no $10.000";
 * "si piden delivery los domingos, avisa que no hacemos"). La IA decide qué
 * cambiar en la base de conocimiento, muestra el antes y el después, y el
 * dueño confirma. Nada cambia hasta que aprieta aplicar.
 *
 * No toca el tono ni la personalidad del agente (eso está en «Quién es y cómo
 * habla»): solo los datos y las reglas que el agente usa para responder. Así
 * una corrección no le cambia la forma de hablar sin querer.
 */

export interface EditProposal {
  /** Qué se va a hacer: crear una ficha nueva o cambiar una que ya existe. */
  action: 'crear' | 'editar'
  /** Si action = editar, la ficha que cambia. */
  entryId: string | null
  title: string
  /** El contenido actual de la ficha (vacío si es nueva). */
  before: string
  /** El contenido propuesto. */
  after: string
  /** Una frase explicando el cambio, para el dueño. */
  summary: string
}

const SYSTEM = `Eres el editor del conocimiento de un agente de atención por WhatsApp de un negocio en Chile.
El dueño te dice, en lenguaje natural, algo que el agente debería responder distinto o una información nueva.
Tu trabajo es decidir cómo guardar eso en la base de conocimiento del agente, que es una lista de fichas (título + contenido).

Reglas:
- Si lo que dice encaja con una ficha que ya existe, edítala: devuelve su id y el contenido COMPLETO corregido (no solo el cambio).
- Si es información nueva que no calza con ninguna, crea una ficha nueva con un título corto y claro.
- El contenido va en español de Chile, directo, como datos que el agente usará para responder. No escribas el mensaje al cliente: escribe la información o la regla.
- No inventes datos que el dueño no dio (precios, horarios, direcciones). Si falta un dato, guarda solo lo que dijo.
- No cambies el tono ni la personalidad del agente. Solo datos y reglas.

Responde SOLO con un objeto JSON, sin texto alrededor, con esta forma:
{"action":"crear"|"editar","entryId":<id de la ficha a editar o null>,"title":<título>,"after":<contenido nuevo completo>,"summary":<una frase para el dueño explicando el cambio>}`

/** Lo que devuelve el modelo → propuesta validada, o null si no se pudo. */
export function parseProposal(text: string, knowledge: KnowledgeEntry[]): EditProposal | null {
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) return null
  let data: Record<string, unknown>
  try {
    data = JSON.parse(match[0]) as Record<string, unknown>
  } catch {
    return null
  }
  const action = data.action === 'editar' ? 'editar' : 'crear'
  const title = typeof data.title === 'string' ? data.title.trim().slice(0, 120) : ''
  const after = typeof data.after === 'string' ? data.after.trim() : ''
  const summary = typeof data.summary === 'string' ? data.summary.trim() : ''
  if (!after || !title) return null

  if (action === 'editar') {
    const id = typeof data.entryId === 'string' ? data.entryId : ''
    const entry = knowledge.find((k) => k.id === id)
    // Si dijo editar pero el id no existe, se trata como ficha nueva: nunca se
    // pisa una ficha equivocada.
    if (!entry) return { action: 'crear', entryId: null, title, before: '', after, summary }
    return { action: 'editar', entryId: entry.id, title: title || entry.title, before: entry.content, after, summary }
  }
  return { action: 'crear', entryId: null, title, before: '', after, summary }
}

/** Arma la propuesta a partir de la instrucción del dueño. No guarda nada. */
export async function proposeEdit(
  businessId: string,
  config: AgentConfig,
  instruction: string,
): Promise<EditProposal | null> {
  const knowledge = await listKnowledge(businessId)
  const context =
    `Negocio: ${config.businessName} (${config.industry}).\n\n` +
    'Fichas actuales (id · título · contenido):\n' +
    (knowledge.length === 0
      ? '(todavía no hay ninguna)'
      : knowledge.map((k) => `[${k.id}] ${k.title}: ${k.content}`).join('\n'))

  const completion = await getProvider().complete({
    system: SYSTEM,
    context,
    maxTokens: 1500,
    effort: 'low',
    messages: [{ role: 'user', text: `El dueño dice:\n"${instruction.trim()}"\n\nDevuelve el JSON del cambio.` }],
  })
  if (completion.incomplete) return null
  return parseProposal(completion.text, knowledge)
}

/** Aplica una propuesta ya revisada por el dueño. */
export async function applyEdit(businessId: string, proposal: EditProposal): Promise<KnowledgeEntry> {
  if (proposal.action === 'editar' && proposal.entryId) {
    return refreshKnowledgeEntry(proposal.entryId, { title: proposal.title, content: proposal.after })
  }
  return addKnowledgeEntry({
    businessId,
    title: proposal.title,
    content: proposal.after,
    sourceType: 'manual',
    sourceUrl: null,
  })
}
