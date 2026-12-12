import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { assignSeller, getBoard, isStage, setStage, STAGES } from '@/lib/ventas'

/** Tablero de ventas del negocio (ver lib/ventas.ts). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  return NextResponse.json(await getBoard(id))
}

const schema = z.object({
  conversationId: z.string().min(1),
  stage: z.enum(STAGES).optional(),
  /** null = dejarla sin vendedor. */
  sellerId: z.string().min(1).nullable().optional(),
})

/** Mueve una conversación de etapa y/o le cambia el vendedor. */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  const { conversationId, stage, sellerId } = parsed.data

  if (stage && isStage(stage)) {
    const ok = await setStage(id, conversationId, stage)
    if (!ok) return NextResponse.json({ error: 'No encontramos esa conversación.' }, { status: 404 })
  }
  if (sellerId !== undefined) {
    const ok = await assignSeller(id, conversationId, sellerId)
    if (!ok) return NextResponse.json({ error: 'No se pudo asignar.' }, { status: 400 })
  }
  return NextResponse.json(await getBoard(id))
}
