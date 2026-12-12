import { prisma } from './db'
import { getBusiness, decryptCredentials } from './store'
import { sendWhatsAppTemplate } from './whatsapp'
import { SOURCE_LABEL, STAGE_LABEL, type Source, type Stage } from './ventas'

/**
 * Campañas: mandarle un mensaje a un grupo de clientes de una vez.
 *
 * Como van fuera de la ventana de 24 h, solo pueden salir con una plantilla
 * aprobada por Meta, y Meta cobra por cada mensaje. Por eso:
 *
 *  - El negocio ve a cuántas personas le va a llegar ANTES de mandar.
 *  - Se arma la lista completa al momento de crear la campaña, y cada
 *    destinatario se marca uno por uno: si el envío se corta, nadie recibe el
 *    mismo mensaje dos veces.
 *  - Sale de a poco desde el cron, no todo de golpe: una ráfaga de cientos de
 *    mensajes es la forma más rápida de que Meta limite el número.
 *  - Se puede detener a mitad de camino.
 */

/** Cuántos mensajes salen en cada vuelta del cron (cada 10 minutos). */
export const BATCH = 25
/** Nadie entra dos veces a la misma campaña, y tampoco los que ya se fueron. */
const SKIP_STAGES = ['perdido']

export interface CampaignFilters {
  stage?: string
  source?: string
  idleDays?: number
}

export interface CampaignRow {
  id: string
  name: string
  template: string
  status: string
  total: number
  sent: number
  failed: number
  lastError: string | null
  createdAt: string
  finishedAt: string | null
  /** A quiénes apunta, en palabras. */
  audience: string
}

function audienceLabel(f: CampaignFilters): string {
  const parts: string[] = []
  if (f.stage) parts.push(STAGE_LABEL[f.stage as Stage] ?? f.stage)
  if (f.source) parts.push(`llegaron por ${SOURCE_LABEL[f.source as Source] ?? f.source}`)
  if (f.idleDays && f.idleDays > 0) parts.push(`sin hablar hace ${f.idleDays} días o más`)
  return parts.length > 0 ? parts.join(' · ') : 'Todos los contactos de WhatsApp'
}

/** Los contactos que calzan con el filtro. Solo WhatsApp: la plantilla es de ahí. */
export async function audience(businessId: string, f: CampaignFilters, now: Date = new Date()) {
  return prisma.conversation.findMany({
    where: {
      businessId,
      channel: 'whatsapp',
      stage: f.stage ? f.stage : { notIn: SKIP_STAGES },
      ...(f.source ? { source: f.source } : {}),
      ...(f.idleDays && f.idleDays > 0
        ? { updatedAt: { lt: new Date(now.getTime() - f.idleDays * 24 * 60 * 60 * 1000) } }
        : {}),
    },
    select: { id: true, contactName: true, contactHandle: true },
    orderBy: { updatedAt: 'desc' },
    take: 5000,
  })
}

export async function countAudience(businessId: string, f: CampaignFilters, now: Date = new Date()): Promise<number> {
  return (await audience(businessId, f, now)).length
}

export async function listCampaigns(businessId: string): Promise<CampaignRow[]> {
  const rows = await prisma.campaign.findMany({ where: { businessId }, orderBy: { createdAt: 'desc' }, take: 50 })
  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    template: c.template,
    status: c.status,
    total: c.total,
    sent: c.sent,
    failed: c.failed,
    lastError: c.lastError,
    createdAt: c.createdAt.toISOString(),
    finishedAt: c.finishedAt?.toISOString() ?? null,
    audience: audienceLabel({ stage: c.filterStage, source: c.filterSource, idleDays: c.filterIdleDays }),
  }))
}

/**
 * Crea la campaña con su lista ya armada y la deja lista para salir. La
 * plantilla tiene que ser una que el negocio ya tenga aprobada: acá no se
 * verifica contra Meta, pero si no existe el envío falla y queda anotado.
 */
export async function createCampaign(
  businessId: string,
  input: { name: string; template: string; templateLang: string; templateVars: number; filters: CampaignFilters },
): Promise<{ ok: true; id: string; total: number } | { ok: false; error: string }> {
  // Solo las variables que podemos llenar: nombre del contacto y nombre del
  // negocio. Una plantilla que pida más datos no se puede mandar en masa.
  if (input.templateVars > 2) {
    return {
      ok: false,
      error: 'Esa plantilla pide más de dos datos. Para una campaña usa una que solo use el nombre del cliente y el de tu negocio.',
    }
  }
  const people = await audience(businessId, input.filters)
  if (people.length === 0) return { ok: false, error: 'Ningún contacto calza con ese filtro.' }

  const campaign = await prisma.campaign.create({
    data: {
      businessId,
      name: input.name.trim(),
      template: input.template,
      templateLang: input.templateLang,
      templateVars: input.templateVars,
      filterStage: input.filters.stage ?? '',
      filterSource: input.filters.source ?? '',
      filterIdleDays: input.filters.idleDays ?? 0,
      status: 'enviando',
      total: people.length,
      startedAt: new Date(),
      targets: {
        create: people.map((p) => ({
          conversationId: p.id,
          contactName: p.contactName,
          contactHandle: p.contactHandle,
        })),
      },
    },
  })
  return { ok: true, id: campaign.id, total: people.length }
}

export async function stopCampaign(businessId: string, id: string): Promise<void> {
  await prisma.campaign.updateMany({
    where: { id, businessId, status: 'enviando' },
    data: { status: 'detenida', finishedAt: new Date() },
  })
}

export async function resumeCampaign(businessId: string, id: string): Promise<void> {
  await prisma.campaign.updateMany({
    where: { id, businessId, status: 'detenida' },
    data: { status: 'enviando', finishedAt: null },
  })
}

export interface CampaignRunResult {
  sent: number
  failed: number
}

/**
 * Manda la siguiente tanda de cada campaña en curso. Lo llama el cron.
 * Si una campaña falla en todos los primeros intentos (plantilla mal escrita,
 * número desconectado), se detiene sola: no tiene sentido quemar la lista.
 */
export async function runCampaigns(now: Date = new Date()): Promise<CampaignRunResult> {
  const result: CampaignRunResult = { sent: 0, failed: 0 }
  const campaigns = await prisma.campaign.findMany({ where: { status: 'enviando' }, take: 5 })

  for (const campaign of campaigns) {
    const business = await getBusiness(campaign.businessId)
    if (!business) continue
    const credentials = decryptCredentials(business.credentials)

    const targets = await prisma.campaignTarget.findMany({
      where: { campaignId: campaign.id, status: 'pendiente' },
      take: BATCH,
    })
    if (targets.length === 0) {
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: 'enviada', finishedAt: now },
      })
      continue
    }

    let failedInARow = 0
    for (const target of targets) {
      // Se marca antes de mandar: si el proceso se cae justo después del
      // envío, el peor caso es un mensaje menos, nunca uno repetido.
      const claimed = await prisma.campaignTarget.updateMany({
        where: { id: target.id, status: 'pendiente' },
        data: { status: 'enviado', sentAt: now },
      })
      if (claimed.count === 0) continue

      const values = [target.contactName, business.config.businessName].slice(0, campaign.templateVars)
      try {
        await sendWhatsAppTemplate(target.contactHandle, campaign.template, campaign.templateLang, values, credentials)
        await prisma.campaign.update({ where: { id: campaign.id }, data: { sent: { increment: 1 } } })
        result.sent++
        failedInARow = 0
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'error desconocido'
        await prisma.campaignTarget.update({
          where: { id: target.id },
          data: { status: 'error', error: detail.slice(0, 300), sentAt: null },
        })
        await prisma.campaign.update({
          where: { id: campaign.id },
          data: { failed: { increment: 1 }, lastError: detail.slice(0, 300) },
        })
        result.failed++
        failedInARow++
        // Algo está mal de raíz (plantilla, número, permisos): se corta.
        if (failedInARow >= 5) {
          await prisma.campaign.update({
            where: { id: campaign.id },
            data: { status: 'detenida', finishedAt: now },
          })
          break
        }
      }
    }
  }
  return result
}
