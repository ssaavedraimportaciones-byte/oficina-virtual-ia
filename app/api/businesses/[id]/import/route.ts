import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { IntegrationError, importCatalog } from '@/lib/integrations'
import { deleteConnection, listConnections, saveConnection } from '@/lib/integrations/connections'

const schema = z.object({
  source: z.enum(['woocommerce', 'jumpseller', 'shopify', 'tiendanube', 'bsale']),
  credentials: z.record(z.string(), z.string().max(500)).default({}),
  /** Dejar la tienda enlazada: se resincroniza sola cada hora (credenciales cifradas). */
  keepSynced: z.boolean().default(false),
})

/** Tiendas enlazadas del negocio (sin credenciales). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  return NextResponse.json({ connections: await listConnections(id) })
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const source = request.nextUrl.searchParams.get('source') ?? ''
  await deleteConnection(id, source)
  return NextResponse.json({ connections: await listConnections(id) })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const body = await request.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Datos incompletos' }, { status: 400 })
  }

  try {
    const summary = await importCatalog(id, parsed.data.source, parsed.data.credentials)
    if (parsed.data.keepSynced) await saveConnection(id, parsed.data.source, parsed.data.credentials, summary)
    return NextResponse.json({ summary })
  } catch (error) {
    // Los mensajes de IntegrationError están pensados para mostrárselos al dueño.
    if (error instanceof IntegrationError) {
      return NextResponse.json({ error: error.message }, { status: 422 })
    }
    return NextResponse.json({ error: 'No se pudo importar el catálogo.' }, { status: 502 })
  }
}
