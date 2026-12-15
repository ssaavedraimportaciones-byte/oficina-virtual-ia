import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { appUrl } from '@/lib/auth'
import { createUpgradeCheckout } from '@/lib/billing'
import { createPlanSubscription, createSetupPaymentLink, mpPlatformConfigured } from '@/lib/mpPlatform'
import { requireUser } from '@/lib/authz'
import { prisma } from '@/lib/db'
import { monthlyTotal, OFFERED_PLANS, PAID_PLANS } from '@/lib/plans'

const checkoutSchema = z.object({ plan: z.enum(PAID_PLANS) })

export async function POST(request: NextRequest) {
  const user = await requireUser()
  if (user instanceof NextResponse) return user

  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success || !OFFERED_PLANS.includes(parsed.data.plan)) {
    return NextResponse.json({ error: `Elige uno de estos planes: ${OFFERED_PLANS.join(', ')}` }, { status: 400 })
  }

  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
  // La implementación se cobra por negocio: se arma la lista de los que son
  // suyos y todavía no la tienen pagada.
  const owned = await prisma.businessMember.findMany({
    where: { userId: user.id, role: 'OWNER' },
    select: { business: { select: { id: true, setupFeePaidAt: true, setupTier: true } } },
  })
  const unbilled = owned.filter((m) => !m.business.setupFeePaidAt)
  const unbilledBusinessIds = unbilled.map((m) => m.business.id)
  const firstSetupPaid = owned.some((m) => m.business.setupFeePaidAt)
  const firstTier = unbilled[0]?.business.setupTier ?? 'ESTANDAR'

  // Si ZeroVisto cobra por Mercado Pago (hay token de plataforma), ese es el
  // camino: suscripción mensual del plan + link de la implementación del
  // primer local sin pagar. Si no, sigue Stripe como siempre.
  if (mpPlatformConfigured()) {
    try {
      // La mensualidad sale del nivel del agente del primer local y de cuántos locales tiene la cuenta.
      const tier = owned[0]?.business.setupTier ?? firstTier
      const url = await createPlanSubscription(user.id, user.email, parsed.data.plan, monthlyTotal(tier, Math.max(1, owned.length)))
      let setupUrl: string | null = null
      if (unbilledBusinessIds[0]) {
        setupUrl = await createSetupPaymentLink(user.id, unbilledBusinessIds[0], firstTier).catch(() => null)
      }
      return NextResponse.json({ url, setupUrl })
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'No se pudo iniciar el cobro por Mercado Pago.' },
        { status: 503 },
      )
    }
  }

  const result = await createUpgradeCheckout(
    { id: user.id, email: user.email, stripeCustomerId: row.stripeCustomerId },
    unbilledBusinessIds,
    parsed.data.plan,
    `${appUrl()}/account?upgrade=ok`,
    `${appUrl()}/account?upgrade=cancelado`,
    firstSetupPaid,
    firstTier,
  )

  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: 503 })
  }
  return NextResponse.json({ url: result.url })
}
