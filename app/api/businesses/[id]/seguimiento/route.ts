import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { FOLLOW_UP_DELAY_OPTIONS, getFollowUpSettings, saveFollowUpSettings } from '@/lib/followUps'

/** Seguimiento automático del negocio (ver lib/followUps.ts). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const settings = await getFollowUpSettings(id)
  if (!settings) return NextResponse.json({ error: 'No existe.' }, { status: 404 })
  return NextResponse.json({ settings })
}

const schema = z.object({
  followUpsEnabled: z.boolean().optional(),
  followUpDelayMinutes: z
    .number()
    .int()
    .refine((n) => (FOLLOW_UP_DELAY_OPTIONS as readonly number[]).includes(n))
    .optional(),
  followUpOffer: z.string().max(200).optional(),
  appointmentRemindersEnabled: z.boolean().optional(),
})

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Revisa los datos.' }, { status: 400 })
  return NextResponse.json({ settings: await saveFollowUpSettings(id, parsed.data) })
}
