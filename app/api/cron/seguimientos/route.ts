import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { runFollowUps } from '@/lib/followUps'
import { expireAllUnpaidOrders } from '@/lib/payments'
import { syncDueConnections } from '@/lib/integrations/connections'
import { runCampaigns } from '@/lib/campanas'
import { runMonthlyReports } from '@/lib/informeMensual'
import { resumeExpiredPauses } from '@/lib/pausaPlan'
import { runPipelineRecovery } from '@/lib/pipelineRecovery'
import { prunePlatformLogs } from '@/lib/rateLimit'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Corre el seguimiento automático. Lo llama un programador externo (pg_cron
 * en la base, o Vercel Cron) cada 10 minutos con `Authorization: Bearer
 * CRON_SECRET`. Sin CRON_SECRET configurado no corre: no puede quedar abierto.
 */
function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret || secret.length < 24) return false
  const got = Buffer.from(request.headers.get('authorization') ?? '')
  const want = Buffer.from(`Bearer ${secret}`)
  return got.length === want.length && timingSafeEqual(got, want)
}

async function handle(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
  const expired = await expireAllUnpaidOrders().catch((error) => {
    console.error('[cron] vencer pedidos:', error)
    return 0
  })
  // Cada tarea va aislada: si una falla, las demás igual corren (sin esto, un
  // error en el seguimiento dejaba sin sincronizar las tiendas y sin enviar
  // las campañas en esa corrida).
  const result = await runFollowUps().catch((error) => {
    console.error('[cron] seguimiento:', error)
    return { payments: 0, appointments: 0, interested: 0, skipped: 0, errors: 1 }
  })
  // Stock y precios de tiendas enlazadas (Shopify, Bsale...), una vez por hora cada una.
  const synced = await syncDueConnections().catch((error) => {
    console.error('[cron] sincronizar tiendas:', error)
    return 0
  })
  // Campañas en curso: la siguiente tanda, de a poco.
  const campaigns = await runCampaigns().catch((error) => {
    console.error('[cron] campañas:', error)
    return { sent: 0, failed: 0 }
  })
  // Informe del mes pasado a los dueños, los primeros días de cada mes (una vez por negocio).
  const reports = await runMonthlyReports().catch((error) => {
    console.error('[cron] informe mensual:', error)
    return { sent: 0 }
  })
  // Pausas que llegaron al tope de 3 meses: se reanudan solas.
  const resumed = await resumeExpiredPauses().catch((error) => {
    console.error('[cron] reanudar pausas:', error)
    return 0
  })
  // Poda de tablas que solo crecen (rate limit y registro de la API).
  const pruned = await prunePlatformLogs().catch((error) => {
    console.error('[cron] podar registros:', error)
    return { rateLimitHits: 0, apiAccessLogs: 0 }
  })
  return NextResponse.json({ ok: true, expired, synced, campaigns, reports, resumed, pruned, ...result })
}

export const GET = handle
export const POST = handle
