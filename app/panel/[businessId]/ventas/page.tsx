'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'

type Stage = 'nuevo' | 'calificado' | 'cotizado' | 'ganado' | 'perdido'

interface Card {
  id: string
  contactName: string
  contactHandle: string
  channel: string
  stage: Stage
  source: string
  sellerId: string | null
  sellerName: string | null
  agentPaused: boolean
  handoffReason: string
  lastText: string
  hoursIdle: number
}
interface Seller {
  id: string
  name: string
  phone: string
  email: string
  active: boolean
  load?: number
}
interface Board {
  cards: Card[]
  sellers: Seller[]
  sources: { source: string; label: string; count: number }[]
}

const COLUMNS: { stage: Stage; label: string; hint: string }[] = [
  { stage: 'nuevo', label: 'Entrante', hint: 'Escribió y falta saber qué necesita' },
  { stage: 'calificado', label: 'Interesado', hint: 'Ya se sabe qué quiere' },
  { stage: 'cotizado', label: 'Esperando respuesta', hint: 'Tiene precio u hora: falta que decida' },
  { stage: 'ganado', label: 'Cerrado', hint: 'Compró, agendó o reservó' },
]

const SOURCE_LABEL: Record<string, string> = {
  instagram: 'Instagram',
  google: 'Google',
  recomendacion: 'Recomendación',
  web: 'Su sitio web',
  publicidad: 'Publicidad',
  cliente: 'Ya era cliente',
  otro: 'Otro',
}

function idle(hours: number): string {
  if (hours < 1) return 'recién'
  if (hours < 24) return `hace ${hours} h`
  const d = Math.round(hours / 24)
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`
}

export default function VentasPage() {
  const { businessId } = useParams<{ businessId: string }>()
  const [board, setBoard] = useState<Board | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [openSellers, setOpenSellers] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')

  const load = useCallback(() => {
    fetch(`/api/businesses/${businessId}/tablero`)
      .then((r) => r.json())
      .then((d: Board) => setBoard(d))
  }, [businessId])
  useEffect(load, [load])

  async function patch(body: Record<string, unknown>) {
    setBusy(String(body.conversationId))
    const r = await fetch(`/api/businesses/${businessId}/tablero`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (r.ok) setBoard(await r.json())
    setBusy(null)
  }

  async function sellers(method: string, body?: Record<string, unknown>, query = '') {
    const r = await fetch(`/api/businesses/${businessId}/vendedores${query}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (r.ok) {
      const d = (await r.json()) as { sellers: Seller[] }
      setBoard((b) => (b ? { ...b, sellers: d.sellers } : b))
      load()
    }
  }

  if (!board) return <p className="p-6 text-gray-400">Cargando…</p>

  const total = board.sources.reduce((n, s) => n + s.count, 0)
  const lost = board.cards.filter((c) => c.stage === 'perdido')

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white">Tus ventas</h1>
          <p className="mt-1 text-sm text-gray-400">
            En qué va cada cliente. El agente mueve las tarjetas solo cuando pasa algo; tú las mueves cuando quieras.
          </p>
        </div>
        <button
          onClick={() => setOpenSellers((v) => !v)}
          className="rounded-md border border-gray-700 px-3 py-1.5 text-sm text-gray-300 hover:border-amber-500 hover:text-amber-400"
        >
          {board.sellers.length > 0 ? `Tu equipo (${board.sellers.length})` : 'Agregar a tu equipo'}
        </button>
      </div>

      {openSellers && (
        <section className="mb-6 rounded-lg border border-gray-800 p-4">
          <p className="text-sm text-gray-300">
            Quién atiende. Cuando el agente pasa un cliente a una persona, le toca al que tenga menos encima, y le
            avisamos.
          </p>
          <ul className="mt-3 divide-y divide-gray-800">
            {board.sellers.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-gray-100">
                  {s.name}
                  {s.phone && <span className="ml-2 text-xs text-gray-500">+{s.phone}</span>}
                  <span className="ml-2 text-xs text-gray-500">{s.load ?? 0} abiertas</span>
                </span>
                <button
                  onClick={() => sellers('DELETE', undefined, `?sellerId=${s.id}`)}
                  className="text-xs text-gray-500 hover:text-red-400"
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              void sellers('POST', { name, phone })
              setName('')
              setPhone('')
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre"
              className="input flex-1"
              maxLength={60}
            />
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="WhatsApp (opcional): 56912345678"
              className="input flex-1"
              maxLength={25}
            />
            <button className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400">
              Agregar
            </button>
          </form>
        </section>
      )}

      {total > 0 && (
        <section className="mb-6 rounded-lg border border-gray-800 p-4">
          <p className="text-sm font-medium text-white">¿Cómo te encontraron?</p>
          <ul className="mt-3 flex flex-col gap-2">
            {board.sources.map((s) => (
              <li key={s.source} className="flex items-center gap-3 text-sm">
                <span className="w-32 shrink-0 text-gray-300">{SOURCE_LABEL[s.source] ?? s.label}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-800">
                  <span className="block h-full rounded-full bg-amber-500" style={{ width: `${(s.count / total) * 100}%` }} />
                </span>
                <span className="w-8 text-right text-gray-500">{s.count}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-gray-500">
            Lo anota el agente cuando el cliente lo cuenta. Nunca lo inventa, así que no están todos.
          </p>
        </section>
      )}

      <div className="grid gap-3 lg:grid-cols-4">
        {COLUMNS.map((col) => {
          const cards = board.cards.filter((c) => c.stage === col.stage)
          return (
            <section key={col.stage} className="rounded-lg border border-gray-800 bg-gray-900/30 p-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-medium text-white">{col.label}</h2>
                <span className="text-xs text-gray-500">{cards.length}</span>
              </div>
              <p className="mt-0.5 text-xs text-gray-500">{col.hint}</p>

              <ul className="mt-3 flex flex-col gap-2">
                {cards.map((c) => (
                  <li
                    key={c.id}
                    className={`rounded-lg border p-3 ${busy === c.id ? 'opacity-50' : ''} ${
                      c.agentPaused ? 'border-amber-500/40 bg-amber-500/[0.05]' : 'border-gray-800 bg-gray-950/60'
                    }`}
                  >
                    <Link href={`/panel/${businessId}/conversaciones/${c.id}`} className="block">
                      <p className="truncate text-sm font-medium text-gray-100">{c.contactName}</p>
                      <p className="mt-0.5 truncate text-xs text-gray-500">{c.lastText || 'Sin mensajes'}</p>
                    </Link>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] text-gray-500">
                      <span>{idle(c.hoursIdle)}</span>
                      {c.source && <span className="text-gray-400">· {SOURCE_LABEL[c.source] ?? c.source}</span>}
                      {c.agentPaused && <span className="text-amber-400">· espera a una persona</span>}
                    </p>
                    <div className="mt-2 grid gap-1.5">
                      <select
                        value={c.stage}
                        onChange={(e) => patch({ conversationId: c.id, stage: e.target.value })}
                        aria-label={`Etapa de ${c.contactName}`}
                        className="w-full rounded border border-gray-800 bg-gray-900 px-2 py-1.5 text-xs text-gray-200"
                      >
                        {COLUMNS.map((o) => (
                          <option key={o.stage} value={o.stage}>
                            {o.label}
                          </option>
                        ))}
                        <option value="perdido">No prosperó</option>
                      </select>
                      {board.sellers.length > 0 && (
                        <select
                          value={c.sellerId ?? ''}
                          onChange={(e) => patch({ conversationId: c.id, sellerId: e.target.value || null })}
                          aria-label={`Quién atiende a ${c.contactName}`}
                          className="w-full rounded border border-gray-800 bg-gray-900 px-2 py-1.5 text-xs text-gray-200"
                        >
                          <option value="">Sin asignar</option>
                          {board.sellers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </li>
                ))}
                {cards.length === 0 && <li className="py-6 text-center text-xs text-gray-600">Vacío</li>}
              </ul>
            </section>
          )
        })}
      </div>

      {lost.length > 0 && (
        <details className="mt-4 rounded-lg border border-gray-800 p-3">
          <summary className="cursor-pointer text-sm text-gray-400">No prosperaron ({lost.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {lost.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 text-sm">
                <Link href={`/panel/${businessId}/conversaciones/${c.id}`} className="truncate text-gray-300">
                  {c.contactName}
                </Link>
                <button
                  onClick={() => patch({ conversationId: c.id, stage: 'calificado' })}
                  className="shrink-0 text-xs text-gray-500 hover:text-amber-400"
                >
                  Volver a interesado
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {board.cards.length === 0 && (
        <p className="mt-6 text-sm text-gray-500">
          Todavía no hay conversaciones. Cuando lleguen, aparecen acá ordenadas por etapa.
        </p>
      )}
    </div>
  )
}
