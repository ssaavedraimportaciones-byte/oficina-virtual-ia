import { randomBytes } from 'node:crypto'
import { prisma } from '../db'
import { decryptSecret, encryptSecret } from '../secrets'
import { getAdapter, importCatalog, type ImportSummary } from './index'
import { IntegrationError } from './types'

/**
 * Conexiones guardadas: la tienda o el sistema de stock queda enlazado y el
 * catálogo (precios y stock) se resincroniza solo cada hora desde el cron.
 * Así el agente nunca ofrece algo que en la tienda ya se agotó.
 */

export const SYNC_EVERY_MS = 55 * 60 * 1000
const MAX_SYNC_PER_RUN = 5

export interface ConnectionInfo {
  source: string
  label: string
  autoSync: boolean
  lastSyncAt: string | null
  lastError: string | null
  lastSummary: ImportSummary | null
}

export async function listConnections(businessId: string): Promise<ConnectionInfo[]> {
  // La agenda (AgendaPro) se guarda en la misma tabla pero no es una tienda: va aparte en el panel.
  const rows = await prisma.catalogConnection.findMany({ where: { businessId, source: { not: 'agendapro' } }, orderBy: { createdAt: 'asc' } })
  return rows.map((r) => ({
    source: r.source,
    label: getAdapter(r.source)?.label ?? r.source,
    autoSync: r.autoSync,
    lastSyncAt: r.lastSyncAt?.toISOString() ?? null,
    lastError: r.lastError,
    lastSummary: (r.lastSummary as ImportSummary | null) ?? null,
  }))
}

/** Guarda (o reemplaza) la conexión después de una importación exitosa. */
export async function saveConnection(
  businessId: string,
  source: string,
  credentials: Record<string, string>,
  summary: ImportSummary,
): Promise<void> {
  const data = {
    credentials: encryptSecret(JSON.stringify(credentials)),
    autoSync: true,
    lastSyncAt: new Date(),
    lastError: null,
    lastSummary: summary as object,
  }
  await prisma.catalogConnection.upsert({
    where: { businessId_source: { businessId, source } },
    create: { businessId, source, ...data },
    update: data,
  })
}

export async function deleteConnection(businessId: string, source: string): Promise<void> {
  await prisma.catalogConnection.deleteMany({ where: { businessId, source } })
}

/** Sincroniza una conexión guardada ahora mismo. */
export async function syncConnection(id: string): Promise<ImportSummary | null> {
  const row = await prisma.catalogConnection.findUnique({ where: { id } })
  if (!row) return null
  try {
    const credentials = JSON.parse(decryptSecret(row.credentials)) as Record<string, string>
    const summary = await importCatalog(row.businessId, row.source, credentials)
    await prisma.catalogConnection.update({
      where: { id },
      data: { lastSyncAt: new Date(), lastError: null, lastSummary: summary as object },
    })
    return summary
  } catch (error) {
    const message = error instanceof IntegrationError ? error.message : 'No se pudo sincronizar.'
    // Igual se marca la hora: si la tienda está caída, no se reintenta cada 10 minutos.
    await prisma.catalogConnection.update({ where: { id }, data: { lastSyncAt: new Date(), lastError: message } })
    console.error('[integraciones] sincronizar', row.source, error)
    return null
  }
}

/** Lo llama el cron: las conexiones que llevan más de una hora sin sincronizar. */
export async function syncDueConnections(now: Date = new Date()): Promise<number> {
  const due = await prisma.catalogConnection.findMany({
    where: { autoSync: true, OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(now.getTime() - SYNC_EVERY_MS) } }] },
    orderBy: { lastSyncAt: 'asc' },
    take: MAX_SYNC_PER_RUN,
    select: { id: true },
  })
  for (const { id } of due) await syncConnection(id)
  return due.length
}

// --- Enlaces privados (agenda .ics y pedidos .csv) ---

export async function getOrCreateFeedToken(businessId: string, rotate = false): Promise<string> {
  if (!rotate) {
    const row = await prisma.business.findUnique({ where: { id: businessId }, select: { feedToken: true } })
    if (row?.feedToken) return row.feedToken
  }
  const token = randomBytes(24).toString('base64url')
  await prisma.business.update({ where: { id: businessId }, data: { feedToken: token } })
  return token
}

export async function businessIdForFeed(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null
  const row = await prisma.business.findUnique({ where: { feedToken: token }, select: { id: true } })
  return row?.id ?? null
}
