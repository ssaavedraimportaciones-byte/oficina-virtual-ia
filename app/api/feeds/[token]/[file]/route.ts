import { NextResponse } from 'next/server'
import { agendaIcs, contactsCsv, ordersCsv } from '@/lib/feeds'
import { businessIdForFeed } from '@/lib/integrations/connections'

export const dynamic = 'force-dynamic'

/**
 * Enlaces privados: /api/feeds/<clave>/agenda.ics | pedidos.csv | contactos.csv.
 * La clave larga y aleatoria es la autenticación (como el "iCal secreto" de
 * Google); se puede rotar desde el panel si se filtra.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string; file: string }> }) {
  const { token, file } = await params
  const businessId = await businessIdForFeed(token)
  if (!businessId) return NextResponse.json({ error: 'Enlace no válido.' }, { status: 404 })

  const headers = { 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex' }
  if (file === 'agenda.ics') {
    return new NextResponse(await agendaIcs(businessId), {
      headers: { ...headers, 'Content-Type': 'text/calendar; charset=utf-8' },
    })
  }
  if (file === 'pedidos.csv' || file === 'contactos.csv') {
    const body = file === 'pedidos.csv' ? await ordersCsv(businessId) : await contactsCsv(businessId)
    return new NextResponse(body, { headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' } })
  }
  return NextResponse.json({ error: 'No existe.' }, { status: 404 })
}
