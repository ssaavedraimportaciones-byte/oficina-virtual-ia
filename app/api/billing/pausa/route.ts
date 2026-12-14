import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireUser } from '@/lib/authz'
import { pausePlan, PauseError } from '@/lib/pausaPlan'

const Body = z.object({ pausar: z.boolean() })

/** Pausa o reanuda el plan (temporada baja). */
export async function POST(request: NextRequest) {
  const user = await requireUser()
  if (user instanceof NextResponse) return user
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 400 })
  try {
    return NextResponse.json(await pausePlan(user.id, parsed.data.pausar))
  } catch (error) {
    if (error instanceof PauseError) return NextResponse.json({ error: error.message }, { status: 400 })
    console.error('[billing/pausa]', error)
    return NextResponse.json({ error: 'No se pudo cambiar la pausa en Mercado Pago. Intenta de nuevo en un momento.' }, { status: 502 })
  }
}
