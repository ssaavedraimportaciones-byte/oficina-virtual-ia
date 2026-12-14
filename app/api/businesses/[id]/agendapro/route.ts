import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { AgendaProError, agendaProStatus, deleteAgendaProConfig, listLocations, saveAgendaProConfig } from '@/lib/integrations/agendapro'

/** Estado de la conexión con AgendaPro (nunca devuelve la clave). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  return NextResponse.json(await agendaProStatus(id))
}

const Body = z.object({
  apiKey: z.string().trim().min(8).max(300),
  locationId: z.number().int().positive().optional(),
})

/**
 * Dos pasos: con solo la clave, la valida y devuelve los locales para elegir;
 * con clave y local, guarda la conexión (la clave queda cifrada).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Pega la clave de API de AgendaPro.' }, { status: 400 })
  try {
    const locations = await listLocations(parsed.data.apiKey)
    if (locations.length === 0) return NextResponse.json({ error: 'La cuenta de AgendaPro no tiene locales activos.' }, { status: 400 })
    if (!parsed.data.locationId) {
      if (locations.length > 1) return NextResponse.json({ locations })
    }
    const loc = parsed.data.locationId ? locations.find((l) => l.id === parsed.data.locationId) : locations[0]
    if (!loc) return NextResponse.json({ error: 'Ese local no está en tu cuenta de AgendaPro.' }, { status: 400 })
    await saveAgendaProConfig(id, { apiKey: parsed.data.apiKey, locationId: loc.id, locationName: loc.name })
    return NextResponse.json(await agendaProStatus(id))
  } catch (error) {
    const message = error instanceof AgendaProError ? error.message : 'No se pudo conectar con AgendaPro.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  await deleteAgendaProConfig(id)
  return NextResponse.json(await agendaProStatus(id))
}
