import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { runFollowUps } from '@/lib/followUps'
import { expireAllUnpaidOrders } from '@/lib/payments'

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
  const result = await runFollowUps()
  return NextResponse.json({ ok: true, expired, ...result })
}

export const GET = handle
export const POST = handle
