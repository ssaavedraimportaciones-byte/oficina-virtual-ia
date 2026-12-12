import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { applyEdit, proposeEdit, type EditProposal } from '@/lib/editarIA'
import { getBusiness } from '@/lib/store'

/** Propone un cambio a la base de conocimiento a partir de lo que dice el dueño. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const parsed = z.object({ instruction: z.string().min(3).max(1000) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Cuéntame qué quieres cambiar.' }, { status: 400 })

  const business = await getBusiness(id)
  if (!business) return NextResponse.json({ error: 'No existe.' }, { status: 404 })

  try {
    const proposal = await proposeEdit(id, business.config, parsed.data.instruction)
    if (!proposal) return NextResponse.json({ error: 'No pude entender el cambio. Dímelo de otra forma.' }, { status: 422 })
    return NextResponse.json({ proposal })
  } catch (error) {
    console.error('[editar-ia] propuesta:', error)
    return NextResponse.json({ error: 'No se pudo preparar el cambio. Intenta de nuevo.' }, { status: 503 })
  }
}

const applySchema = z.object({
  action: z.enum(['crear', 'editar']),
  entryId: z.string().nullable(),
  title: z.string().min(1).max(120),
  before: z.string(),
  after: z.string().min(1),
  summary: z.string(),
})

/** Aplica el cambio que el dueño ya revisó. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const parsed = applySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  const entry = await applyEdit(id, parsed.data as EditProposal)
  return NextResponse.json({ entry })
}
