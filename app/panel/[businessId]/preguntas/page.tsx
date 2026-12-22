'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import type { UnansweredQuestion } from '@/lib/types'

export default function PreguntasPage() {
  const { businessId } = useParams<{ businessId: string }>()
  const router = useRouter()
  const [questions, setQuestions] = useState<UnansweredQuestion[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [added, setAdded] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch(`/api/businesses/${businessId}/preguntas`)
    setLoadError(!res.ok)
    if (res.ok) setQuestions((await res.json()).questions)
  }, [businessId])

  useEffect(() => {
    load()
  }, [load])

  function handleDone(next: UnansweredQuestion[], answered: boolean) {
    setQuestions(next)
    setAdded(answered)
    router.refresh() // el contador del menú
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-10">
      <h1 className="text-2xl font-bold text-white">Lo que no supe responder</h1>
      <p className="mt-2 text-sm text-gray-400">
        Preguntas de tus clientes que tu agente no pudo contestar con la información que tiene. Respóndelas una vez y
        quedan en{' '}
        <Link href={`/panel/${businessId}/conocimiento`} className="text-amber-400 hover:underline">
          Lo que sabe
        </Link>
        : la próxima vez las contesta solo. Nada se agrega sin que tú lo apruebes.
      </p>

      {added && <p className="mt-4 text-sm text-success">Listo: tu agente ya lo sabe.</p>}
      {loadError && <p className="mt-6 text-sm text-danger">No se pudieron cargar las preguntas. Recarga la página.</p>}

      {questions === null ? (
        !loadError && <p className="mt-8 text-sm text-gray-500">Cargando…</p>
      ) : questions.length === 0 ? (
        <p className="mt-8 rounded-lg border border-gray-800 p-6 text-sm text-gray-400">
          No hay preguntas pendientes. Cuando tu agente no sepa algo, aparecerá aquí.
        </p>
      ) : (
        <ul className="mt-8 flex flex-col gap-4">
          {questions.map((q) => (
            <QuestionCard key={q.id} businessId={businessId} item={q} onDone={handleDone} onStale={load} />
          ))}
        </ul>
      )}
    </div>
  )
}

function QuestionCard({
  businessId,
  item,
  onDone,
  onStale,
}: {
  businessId: string
  item: UnansweredQuestion
  onDone: (next: UnansweredQuestion[], answered: boolean) => void
  onStale: () => void
}) {
  const [question, setQuestion] = useState(item.question)
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(body: { action: 'responder'; question: string; answer: string } | { action: 'descartar' }) {
    setBusy(true)
    setError(null)
    const res = await fetch(`/api/businesses/${businessId}/preguntas`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, ...body }),
    }).catch(() => null)
    setBusy(false)
    if (res?.ok) return onDone((await res.json()).questions, body.action === 'responder')
    if (res?.status === 404) return onStale()
    setError('No se pudo guardar. Intenta de nuevo.')
  }

  return (
    <li className="rounded-lg border border-gray-800 p-5">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send({ action: 'responder', question, answer })
        }}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
          <span>{new Date(item.createdAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}</span>
          {item.timesAsked > 1 && <span className="text-amber-400">La preguntaron {item.timesAsked} veces</span>}
          {item.conversationId && (
            <Link
              href={`/panel/${businessId}/conversaciones/${item.conversationId}`}
              className="text-amber-400 hover:underline"
            >
              Ver conversación
            </Link>
          )}
        </div>
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Pregunta
          <input
            required
            minLength={3}
            maxLength={300}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="input"
          />
        </label>
        {item.context && <p className="text-xs text-gray-500">{item.context}</p>}
        <label className="flex flex-col gap-1 text-xs text-gray-500">
          Tu respuesta
          <textarea
            required
            rows={3}
            maxLength={4000}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Escríbela como se la dirías a un cliente"
            className="input"
          />
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={busy || !answer.trim()}
            className="rounded-md bg-amber-500 px-5 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {busy ? 'Guardando…' : 'Enseñárselo a mi agente'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => send({ action: 'descartar' })}
            className="text-sm text-gray-400 hover:text-white disabled:opacity-50"
          >
            Descartar
          </button>
        </div>
      </form>
    </li>
  )
}
