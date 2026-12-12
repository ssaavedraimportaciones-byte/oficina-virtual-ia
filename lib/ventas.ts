import { prisma } from './db'
import { emailOwners, type OwnerEmail } from './notifications'
import { appUrl } from './auth'
import { sendWhatsAppMessage } from './whatsapp'
import { sendTemplateFor } from './plantillas'
import { prisma as db } from './db'
import { decryptCredentials } from './store'
import type { Business } from './types'

/**
 * Tablero de ventas. Hasta acá el panel mostraba conversaciones sueltas: se
 * veía quién escribió, pero no en qué va cada uno. Esto ordena a los
 * contactos por etapa, les pone un vendedor a cargo y guarda cómo llegaron,
 * que es lo que después dice dónde conviene gastar en publicidad.
 *
 * Las etapas las mueve el agente cuando pasa algo concreto (agendó, pidió,
 * reservó, pidió precio) y el equipo a mano desde el tablero. Nada se adivina.
 */

export const STAGES = ['nuevo', 'calificado', 'cotizado', 'ganado', 'perdido'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  nuevo: 'Entrante',
  calificado: 'Interesado',
  cotizado: 'Esperando respuesta',
  ganado: 'Cerrado',
  perdido: 'No prosperó',
}

export const STAGE_HINT: Record<Stage, string> = {
  nuevo: 'Escribió y todavía no se sabe qué necesita.',
  calificado: 'Ya se sabe qué quiere y le sirve lo que vendes.',
  cotizado: 'Le pasaste precio, hora o presupuesto: falta que decida.',
  ganado: 'Compró, agendó o reservó.',
  perdido: 'Dijo que no, o se enfrió.',
}

export const SOURCES = ['instagram', 'google', 'recomendacion', 'web', 'publicidad', 'cliente', 'otro'] as const
export type Source = (typeof SOURCES)[number]

export const SOURCE_LABEL: Record<Source, string> = {
  instagram: 'Instagram',
  google: 'Google',
  recomendacion: 'Recomendación',
  web: 'Su sitio web',
  publicidad: 'Publicidad',
  cliente: 'Ya era cliente',
  otro: 'Otro',
}

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value)
}

/** Lo que diga el contacto, llevado a una de las opciones. Sin forzar: lo que no calza es 'otro'. */
export function normalizeSource(raw: string): Source | null {
  const t = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
  if (!t) return null
  if (/instagram|ig\b|insta|reel|historia|story/.test(t)) return 'instagram'
  if (/google|buscador|busque|busca|maps|mapa/.test(t)) return 'google'
  if (/recomend|amig|familiar|conocid|prima|hermana|me dijeron|me hablaron|boca/.test(t)) return 'recomendacion'
  if (/pagina|sitio|web|landing/.test(t)) return 'web'
  if (/publicidad|anuncio|aviso|pauta|facebook ads|tiktok|volante|flyer|cartel|letrero|pase por fuera|pasando/.test(t)) {
    return 'publicidad'
  }
  if (/ya (soy|era|fui) cliente|compre antes|siempre compro|cliente antiguo|vuelvo/.test(t)) return 'cliente'
  return 'otro'
}

/**
 * Una etapa nunca retrocede sola. El agente puede avanzar a alguien que
 * mostró interés, pero no puede devolver a "entrante" a quien ya compró: eso
 * solo lo hace una persona desde el tablero.
 */
export function canAgentMove(from: string, to: Stage): boolean {
  if (from === 'ganado' || from === 'perdido') return false
  return STAGES.indexOf(to) > STAGES.indexOf(from as Stage) || to === 'perdido'
}

export interface SellerRow {
  id: string
  name: string
  phone: string
  email: string
  active: boolean
  /** Conversaciones abiertas que tiene encima ahora mismo. */
  load?: number
}

export async function listSellers(businessId: string): Promise<SellerRow[]> {
  const rows = await prisma.seller.findMany({
    where: { businessId },
    orderBy: { createdAt: 'asc' },
    include: { _count: { select: { conversations: { where: { stage: { in: ['nuevo', 'calificado', 'cotizado'] } } } } } },
  })
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    active: r.active,
    load: r._count.conversations,
  }))
}

export async function addSeller(
  businessId: string,
  input: { name: string; phone?: string; email?: string },
): Promise<SellerRow> {
  const r = await prisma.seller.create({
    data: {
      businessId,
      name: input.name.trim(),
      phone: (input.phone ?? '').replace(/\D/g, ''),
      email: (input.email ?? '').trim(),
    },
  })
  return { id: r.id, name: r.name, phone: r.phone, email: r.email, active: r.active, load: 0 }
}

export async function updateSeller(
  businessId: string,
  id: string,
  input: { name?: string; phone?: string; email?: string; active?: boolean },
): Promise<void> {
  await prisma.seller.updateMany({
    where: { id, businessId },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.phone !== undefined ? { phone: input.phone.replace(/\D/g, '') } : {}),
      ...(input.email !== undefined ? { email: input.email.trim() } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
    },
  })
}

export async function deleteSeller(businessId: string, id: string): Promise<void> {
  await prisma.seller.deleteMany({ where: { id, businessId } })
}

export interface BoardCard {
  id: string
  contactName: string
  contactHandle: string
  channel: string
  stage: Stage
  source: string
  sellerId: string | null
  sellerName: string | null
  agentPaused: boolean
  handoffReason: string
  lastText: string
  updatedAt: string
  /** Horas desde el último mensaje: lo que marca si alguien está quedando esperando. */
  hoursIdle: number
}

export interface Board {
  cards: BoardCard[]
  sellers: SellerRow[]
  /** Cuántos contactos llegaron por cada canal (todo el historial). */
  sources: { source: string; label: string; count: number }[]
}

export async function getBoard(businessId: string, now: Date = new Date()): Promise<Board> {
  const [rows, sellers, grouped] = await Promise.all([
    prisma.conversation.findMany({
      where: { businessId },
      orderBy: { updatedAt: 'desc' },
      take: 300,
      include: {
        seller: { select: { id: true, name: true } },
        messages: { orderBy: { timestamp: 'desc' }, take: 1, select: { text: true } },
      },
    }),
    listSellers(businessId),
    prisma.conversation.groupBy({
      by: ['source'],
      where: { businessId, source: { not: '' } },
      _count: { _all: true },
    }),
  ])

  return {
    cards: rows.map((c) => ({
      id: c.id,
      contactName: c.contactName,
      contactHandle: c.contactHandle,
      channel: c.channel,
      stage: (isStage(c.stage) ? c.stage : 'nuevo') as Stage,
      source: c.source,
      sellerId: c.sellerId,
      sellerName: c.seller?.name ?? null,
      agentPaused: c.agentPaused,
      handoffReason: c.handoffReason,
      lastText: c.messages[0]?.text ?? '',
      updatedAt: c.updatedAt.toISOString(),
      hoursIdle: Math.max(0, Math.round((now.getTime() - c.updatedAt.getTime()) / 3600000)),
    })),
    sellers,
    sources: grouped
      .map((g) => ({
        source: g.source,
        label: SOURCE_LABEL[g.source as Source] ?? g.source,
        count: g._count._all,
      }))
      .sort((a, b) => b.count - a.count),
  }
}

/** Mueve una conversación de etapa. `byAgent` limita los saltos que puede dar el agente. */
export async function setStage(
  businessId: string,
  conversationId: string,
  stage: Stage,
  byAgent = false,
): Promise<boolean> {
  const current = await prisma.conversation.findFirst({
    where: { id: conversationId, businessId },
    select: { stage: true },
  })
  if (!current) return false
  if (current.stage === stage) return true
  if (byAgent && !canAgentMove(current.stage, stage)) return false
  await prisma.conversation.updateMany({
    where: { id: conversationId, businessId },
    data: { stage, stageChangedAt: new Date() },
  })
  return true
}

/** Guarda cómo llegó el contacto. Solo la primera vez: después manda lo que ya dijo. */
export async function setSource(businessId: string, conversationId: string, source: Source): Promise<void> {
  await prisma.conversation.updateMany({
    where: { id: conversationId, businessId, source: '' },
    data: { source },
  })
}

export async function assignSeller(
  businessId: string,
  conversationId: string,
  sellerId: string | null,
): Promise<boolean> {
  if (sellerId) {
    const seller = await prisma.seller.findFirst({ where: { id: sellerId, businessId }, select: { id: true } })
    if (!seller) return false
  }
  const done = await prisma.conversation.updateMany({ where: { id: conversationId, businessId }, data: { sellerId } })
  return done.count > 0
}

/**
 * Reparte al vendedor activo con menos conversaciones encima. Empate: el más
 * antiguo, así el turno rota. Devuelve a quién le tocó, o null si el negocio
 * todavía no cargó vendedores.
 */
export async function autoAssign(businessId: string, conversationId: string): Promise<SellerRow | null> {
  const sellers = (await listSellers(businessId)).filter((s) => s.active)
  if (sellers.length === 0) return null
  const pick = sellers.reduce((best, s) => ((s.load ?? 0) < (best.load ?? 0) ? s : best), sellers[0])
  const ok = await assignSeller(businessId, conversationId, pick.id)
  return ok ? pick : null
}

/**
 * Le avisa al vendedor que le tocó un cliente. Por WhatsApp si cargó su
 * número y la plantilla no hace falta (le escribimos desde el número del
 * negocio: Meta solo lo permite si el vendedor escribió a ese número en las
 * últimas 24 h, así que puede fallar), y siempre por correo a los dueños.
 * Best-effort: nunca frena la respuesta al cliente.
 */
export async function notifyAssignment(
  business: Business,
  seller: SellerRow,
  contactName: string,
  conversationId: string,
  reason: string,
): Promise<void> {
  const url = `${appUrl()}/panel/${business.id}/conversaciones/${conversationId}`
  const text =
    `🔔 ${seller.name}, te toca atender a ${contactName}.\n` +
    `${reason}\n\n` +
    `Míralo acá: ${url}`

  if (seller.phone) {
    // Si el vendedor le escribió al número del negocio hace poco, va un
    // mensaje normal. Si no (lo habitual), Meta exige plantilla aprobada.
    const recent = await db.conversation.findFirst({
      where: {
        businessId: business.id,
        channel: 'whatsapp',
        contactHandle: seller.phone,
        updatedAt: { gt: new Date(Date.now() - 23 * 60 * 60 * 1000) },
      },
      select: { id: true },
    })
    try {
      if (recent) {
        await sendWhatsAppMessage(seller.phone, text, decryptCredentials(business.credentials))
      } else {
        const out = await sendTemplateFor(business, 'vendedor', seller.phone, [seller.name, contactName, reason])
        if (!out.sent) console.warn('[ventas] aviso al vendedor no salió por WhatsApp:', out.detail)
      }
    } catch (error) {
      console.error('[ventas] no se pudo avisar al vendedor por WhatsApp:', error)
    }
  }
  const mail: OwnerEmail = {
    subject: `${contactName} quedó asignado a ${seller.name} — ${business.config.businessName}`,
    text,
    html: `<p>${escapeHtml(contactName)} quedó asignado a <b>${escapeHtml(seller.name)}</b>.</p><p>${escapeHtml(reason)}</p><p><a href="${url}">Ver la conversación</a></p>`,
  }
  await emailOwners(business.id, mail).catch((error) => {
    console.error('[ventas] no se pudo avisar por correo:', error)
  })
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)
}
