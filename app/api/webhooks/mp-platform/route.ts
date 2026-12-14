import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import {
  activatePlan,
  getPlatformPayment,
  getPreapproval,
  mpPlatformConfigured,
  parseReference,
  recordSetupPaid,
  recordSubscriptionPaid,
} from '@/lib/mpPlatform'

/**
 * Avisos de Mercado Pago sobre el cobro de ZeroVisto a sus clientes (plan y
 * implementación). No se confía en el cuerpo: se consulta el pago o la
 * suscripción a la API con el token de la plataforma, y solo si está aprobado
 * se registra y se activa el plan. Siempre 200 salvo error nuestro, para que
 * Mercado Pago no reintente en bucle por avisos que no nos tocan.
 */
export async function POST(request: NextRequest) {
  if (!mpPlatformConfigured()) return NextResponse.json({ ok: true })
  const url = request.nextUrl
  const body = (await request.json().catch(() => null)) as { type?: string; action?: string; data?: { id?: string | number } } | null
  const type = body?.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic')
  const id = String(body?.data?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '')
  if (!id) return NextResponse.json({ ok: true })

  try {
    if (type === 'payment') {
      const payment = await getPlatformPayment(id)
      if (!payment || payment.status !== 'approved') return NextResponse.json({ ok: true })
      const ref = parseReference(payment.externalReference)
      if (!ref) return NextResponse.json({ ok: true })
      if (ref.kind === 'setup') {
        await recordSetupPaid(payment, ref.businessId, ref.userId)
      } else {
        await recordSubscriptionPaid(payment, ref.userId)
        await activatePlan(ref.userId, ref.plan)
      }
    } else if (type === 'subscription_preapproval' || type === 'preapproval') {
      const sub = await getPreapproval(id)
      if (!sub) return NextResponse.json({ ok: true })
      const ref = parseReference(sub.externalReference)
      if (!ref || ref.kind !== 'plan') return NextResponse.json({ ok: true })
      if (sub.status === 'authorized') {
        await activatePlan(ref.userId, ref.plan)
      } else if (sub.status === 'paused') {
        // En pausa (temporada baja) el plan se conserva para reanudarlo; el agente no contesta solo.
        await prisma.user.updateMany({ where: { id: ref.userId, mpPreapprovalId: id, planPausedAt: null }, data: { planPausedAt: new Date() } })
      } else if (sub.status === 'cancelled') {
        await prisma.user.updateMany({ where: { id: ref.userId, mpPreapprovalId: id }, data: { plan: 'FREE', planPausedAt: null } })
      }
    }
  } catch (error) {
    console.error('[mp-platform] no se pudo procesar el aviso:', error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
