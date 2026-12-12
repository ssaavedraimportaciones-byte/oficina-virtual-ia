import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { addSeller, deleteSeller, listSellers, updateSeller } from '@/lib/ventas'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  return NextResponse.json({ sellers: await listSellers(id) })
}

const create = z.object({
  name: z.string().min(2).max(60),
  phone: z.string().max(25).optional(),
  email: z.string().max(120).optional(),
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = create.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Escribe al menos el nombre.' }, { status: 400 })
  await addSeller(id, parsed.data)
  return NextResponse.json({ sellers: await listSellers(id) })
}

const patch = create.partial().extend({ id: z.string().min(1), active: z.boolean().optional() })

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = patch.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  const { id: sellerId, ...rest } = parsed.data
  await updateSeller(id, sellerId, rest)
  return NextResponse.json({ sellers: await listSellers(id) })
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const sellerId = request.nextUrl.searchParams.get('sellerId') ?? ''
  if (sellerId) await deleteSeller(id, sellerId)
  return NextResponse.json({ sellers: await listSellers(id) })
}
