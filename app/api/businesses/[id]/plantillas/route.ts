import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { createSampleTemplate, fetchApprovedTemplates, loadTemplates, saveTemplate, TEMPLATE_USES, USE_SAMPLE } from '@/lib/plantillas'
import { getBusiness } from '@/lib/store'

/**
 * Plantillas aprobadas por Meta y cuál usa el negocio para cada caso.
 * `?buscar=1` vuelve a preguntarle a Meta (una llamada por clic, no en cada
 * carga del panel).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const chosen = await loadTemplates(id)
  if (request.nextUrl.searchParams.get('buscar') !== '1') {
    return NextResponse.json({ chosen, samples: USE_SAMPLE })
  }
  const business = await getBusiness(id)
  if (!business) return NextResponse.json({ error: 'No existe.' }, { status: 404 })
  const found = await fetchApprovedTemplates(business)
  return NextResponse.json({
    chosen,
    samples: USE_SAMPLE,
    ...(found.ok ? { templates: found.templates } : { error: found.reason }),
  })
}

/** Crea en Meta la plantilla sugerida para un uso y la deja elegida. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = z.object({ use: z.enum(TEMPLATE_USES) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  const business = await getBusiness(id)
  if (!business) return NextResponse.json({ error: 'No existe.' }, { status: 404 })

  const created = await createSampleTemplate(business, parsed.data.use)
  const chosen = await loadTemplates(id)
  if (!created.ok) return NextResponse.json({ error: created.reason, chosen }, { status: 400 })
  return NextResponse.json({ chosen, created: created.name })
}

const schema = z.object({
  use: z.enum(TEMPLATE_USES),
  template: z
    .object({ name: z.string().min(1).max(100), language: z.string().min(2).max(10), vars: z.number().int().min(0).max(10) })
    .nullable(),
})

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  return NextResponse.json({ chosen: await saveTemplate(id, parsed.data.use, parsed.data.template) })
}
