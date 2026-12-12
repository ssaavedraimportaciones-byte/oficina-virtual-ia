'use client'

import { useState } from 'react'

interface Proposal {
  action: 'crear' | 'editar'
  entryId: string | null
  title: string
  before: string
  after: string
  summary: string
}

/**
 * Editar con IA: el dueño le dice al agente qué cambiar, en sus palabras, y la
 * IA propone el ajuste a la base de conocimiento. El dueño ve el antes y el
 * después y recién ahí aplica. Nada cambia sin su confirmación.
 */
export default function EditarIA({ businessId, onApplied }: { businessId: string; onApplied: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function proponer() {
    if (text.trim().length < 3) return
    setBusy(true)
    setError(null)
    setDone(null)
    setProposal(null)
    const r = await fetch(`/api/businesses/${businessId}/editar-ia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instruction: text }),
    })
    const d = await r.json()
    if (r.ok) setProposal(d.proposal)
    else setError(d.error ?? 'No se pudo preparar el cambio.')
    setBusy(false)
  }

  async function aplicar() {
    if (!proposal) return
    setBusy(true)
    const r = await fetch(`/api/businesses/${businessId}/editar-ia`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(proposal),
    })
    setBusy(false)
    if (r.ok) {
      setDone(proposal.action === 'editar' ? 'Listo: corregí esa ficha.' : 'Listo: agregué una ficha nueva.')
      setProposal(null)
      setText('')
      onApplied()
    } else {
      setError('No se pudo aplicar el cambio.')
    }
  }

  return (
    <section className="mt-6 rounded-lg border border-amber-500/30 bg-amber-500/[0.04] p-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-3 text-left"
        aria-expanded={open}
      >
        <span className="text-xl" aria-hidden="true">✨</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-white">Corrige al agente hablándole</span>
          <span className="mt-0.5 block text-sm text-gray-400">
            Dile qué respondió mal o qué información nueva debería saber, como le dirías a un empleado. Te muestro el
            cambio antes de guardarlo.
          </span>
        </span>
        <span className="text-sm text-gray-500">{open ? 'Cerrar' : 'Abrir'}</span>
      </button>

      {open && (
        <div className="mt-4">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Ej: Cuando pregunten por el corte de dama, di que son $12.000, no $10.000. · Los domingos no hacemos delivery."
            className="input w-full"
          />
          <button
            type="button"
            onClick={proponer}
            disabled={busy || text.trim().length < 3}
            className="mt-2 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {busy && !proposal ? 'Pensando…' : 'Ver el cambio'}
          </button>

          {error && <p className="mt-3 text-sm text-danger">{error}</p>}
          {done && <p className="mt-3 text-sm text-success">{done}</p>}

          {proposal && (
            <div className="mt-4 rounded-md border border-gray-700 bg-gray-950/60 p-4">
              <p className="text-sm text-gray-300">
                {proposal.action === 'editar' ? 'Voy a corregir la ficha:' : 'Voy a agregar una ficha nueva:'}{' '}
                <span className="font-medium text-white">{proposal.title}</span>
              </p>
              <p className="mt-1 text-xs text-gray-500">{proposal.summary}</p>

              {proposal.action === 'editar' && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-gray-500">Antes</p>
                  <p className="mt-1 rounded bg-red-500/5 p-2 text-xs text-gray-400 line-through decoration-red-500/40">
                    {proposal.before}
                  </p>
                </div>
              )}
              <div className="mt-3">
                <p className="text-xs font-medium text-gray-500">{proposal.action === 'editar' ? 'Después' : 'Contenido'}</p>
                <p className="mt-1 rounded bg-emerald-500/5 p-2 text-xs text-gray-200">{proposal.after}</p>
              </div>

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={aplicar}
                  disabled={busy}
                  className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busy ? 'Aplicando…' : 'Aplicar cambio'}
                </button>
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="rounded-md border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:border-gray-600"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
