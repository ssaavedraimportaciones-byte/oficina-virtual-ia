import { NextRequest, NextResponse } from 'next/server'
import { requireBusinessAccess } from '@/lib/authz'
import { getOrCreateFeedToken, listConnections } from '@/lib/integrations/connections'

function feeds(origin: string, token: string) {
  const base = `${origin}/api/feeds/${token}`
  return { agenda: `${base}/agenda.ics`, pedidos: `${base}/pedidos.csv`, contactos: `${base}/contactos.csv` }
}

/** Tiendas enlazadas y enlaces privados (Google Calendar / Sheets). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const token = await getOrCreateFeedToken(id)
  return NextResponse.json({ connections: await listConnections(id), feeds: feeds(request.nextUrl.origin, token) })
}

/** Rota la clave de los enlaces privados (si se compartió por error). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const token = await getOrCreateFeedToken(id, true)
  return NextResponse.json({ feeds: feeds(request.nextUrl.origin, token) })
}
