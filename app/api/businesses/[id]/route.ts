import { NextRequest, NextResponse } from 'next/server'
import { isBusinessOwner } from '@/lib/auth'
import { requireBusinessAccess } from '@/lib/authz'
import { deleteBusiness, getBusiness, setAlertPhone, updateBusinessConfig } from '@/lib/store'
import { toPublicBusiness } from '@/lib/publicBusiness'
import { agentConfigSchema, alertPhoneSchema } from '@/lib/validation'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const business = await getBusiness(id)
  if (!business) {
    return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 })
  }
  return NextResponse.json({ business: toPublicBusiness(business) })
}

const putSchema = agentConfigSchema.extend({ alertPhone: alertPhoneSchema.optional() })

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const body = await request.json()
  const parsed = putSchema.safeParse(body)
  if (!parsed.success) {
    const badPhone = parsed.error.issues.some((issue) => issue.path[0] === 'alertPhone')
    return NextResponse.json(
      { error: badPhone ? 'Revisa el celular de avisos: escríbelo como +56 9 1234 5678.' : parsed.error.flatten() },
      { status: 400 },
    )
  }

  const existing = await getBusiness(id)
  if (!existing) {
    return NextResponse.json({ error: 'Negocio no encontrado' }, { status: 404 })
  }

  const { alertPhone, ...config } = parsed.data
  let business = await updateBusinessConfig(id, { ...config, configuredAt: existing.config.configuredAt })
  if (alertPhone !== undefined) business = await setAlertPhone(id, alertPhone)
  return NextResponse.json({ business: toPublicBusiness(business) })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  // Borrar el negocio es destructivo (se lleva conversaciones, pedidos, todo):
  // solo el dueño o un admin de plataforma, no cualquier miembro STAFF.
  if (!isBusinessOwner(user, id)) {
    return NextResponse.json({ error: 'Requiere ser dueño del negocio' }, { status: 403 })
  }

  await deleteBusiness(id)
  return NextResponse.json({ ok: true })
}
