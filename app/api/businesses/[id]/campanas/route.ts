import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { countAudience, createCampaign, listCampaigns, resumeCampaign, stopCampaign } from '@/lib/campanas'
import { STAGES } from '@/lib/ventas'

const filters = z.object({
  stage: z.enum(STAGES).optional(),
  source: z.string().max(30).optional(),
  idleDays: z.number().int().min(0).max(365).optional(),
})

/** Campañas del negocio. Con `?contar=1` y filtros, solo cuenta a cuántos llegaría. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const q = request.nextUrl.searchParams
  if (q.get('contar') === '1') {
    const parsed = filters.safeParse({
      stage: q.get('stage') || undefined,
      source: q.get('source') || undefined,
      idleDays: q.get('idleDays') ? Number(q.get('idleDays')) : undefined,
    })
    if (!parsed.success) return NextResponse.json({ error: 'Revisa los filtros.' }, { status: 400 })
    return NextResponse.json({ count: await countAudience(id, parsed.data) })
  }
  return NextResponse.json({ campaigns: await listCampaigns(id) })
}

const create = z.object({
  name: z.string().min(2).max(80),
  template: z.string().min(1).max(100),
  templateLang: z.string().min(2).max(10),
  templateVars: z.number().int().min(0).max(10),
  filters: filters.default({}),
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = create.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })

  const result = await createCampaign(id, parsed.data)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ campaigns: await listCampaigns(id), total: result.total })
}

const patch = z.object({ id: z.string().min(1), action: z.enum(['detener', 'reanudar']) })

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = patch.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  if (parsed.data.action === 'detener') await stopCampaign(id, parsed.data.id)
  else await resumeCampaign(id, parsed.data.id)
  return NextResponse.json({ campaigns: await listCampaigns(id) })
}
