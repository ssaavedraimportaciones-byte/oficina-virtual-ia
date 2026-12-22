import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireBusinessAccess } from '@/lib/authz'
import { readJson } from '@/lib/http'
import { answerQuestion, discardQuestion, listPendingQuestions } from '@/lib/unanswered'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user
  return NextResponse.json({ questions: await listPendingQuestions(id) })
}

const patchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('responder'),
    id: z.string().min(1),
    question: z.string().trim().min(3).max(300),
    answer: z.string().trim().min(1).max(4000),
  }),
  z.object({ action: z.literal('descartar'), id: z.string().min(1) }),
])

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireBusinessAccess(id)
  if (user instanceof NextResponse) return user

  const parsed = patchSchema.safeParse(await readJson(request))
  if (!parsed.success) return NextResponse.json({ error: 'Escribe la pregunta y la respuesta.' }, { status: 400 })

  const data = parsed.data
  const done =
    data.action === 'responder'
      ? await answerQuestion(id, data.id, data.question, data.answer)
      : await discardQuestion(id, data.id)
  if (!done) return NextResponse.json({ error: 'Esa pregunta ya no está pendiente.' }, { status: 404 })
  return NextResponse.json({ questions: await listPendingQuestions(id) })
}
