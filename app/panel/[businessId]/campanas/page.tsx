'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'

interface Campaign {
  id: string
  name: string
  template: string
  status: string
  total: number
  sent: number
  failed: number
  lastError: string | null
  createdAt: string
  audience: string
}
interface Template {
  name: string
  language: string
  vars: number
  body: string
}

const STAGES = [
  { value: '', label: 'Todos' },
  { value: 'nuevo', label: 'Entrantes' },
  { value: 'calificado', label: 'Interesados' },
  { value: 'cotizado', label: 'Esperando respuesta' },
  { value: 'ganado', label: 'Que ya compraron' },
]
const SOURCES = [
  { value: '', label: 'Por donde sea' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'google', label: 'Google' },
  { value: 'recomendacion', label: 'Recomendación' },
  { value: 'web', label: 'Su sitio web' },
  { value: 'publicidad', label: 'Publicidad' },
  { value: 'cliente', label: 'Ya eran clientes' },
]
const IDLE = [
  { value: 0, label: 'Sin importar cuándo hablaron' },
  { value: 7, label: 'Sin hablar hace 7 días o más' },
  { value: 30, label: 'Sin hablar hace 30 días o más' },
  { value: 90, label: 'Sin hablar hace 90 días o más' },
]

const STATUS_LABEL: Record<string, string> = {
  borrador: 'Borrador',
  enviando: 'Enviando',
  enviada: 'Enviada',
  detenida: 'Detenida',
}

export default function CampanasPage() {
  const { businessId } = useParams<{ businessId: string }>()
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null)
  const [templates, setTemplates] = useState<Template[] | null>(null)
  const [name, setName] = useState('')
  const [template, setTemplate] = useState('')
  const [stage, setStage] = useState('')
  const [source, setSource] = useState('')
  const [idleDays, setIdleDays] = useState(0)
  const [count, setCount] = useState<number | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await fetch(`/api/businesses/${businessId}/campanas`)
    if (r.ok) setCampaigns((await r.json()).campaigns)
  }, [businessId])
  useEffect(() => {
    void load()
  }, [load])

  const recount = useCallback(async () => {
    const q = new URLSearchParams({ contar: '1' })
    if (stage) q.set('stage', stage)
    if (source) q.set('source', source)
    if (idleDays) q.set('idleDays', String(idleDays))
    const r = await fetch(`/api/businesses/${businessId}/campanas?${q}`)
    if (r.ok) setCount((await r.json()).count)
  }, [businessId, stage, source, idleDays])
  useEffect(() => {
    void recount()
  }, [recount])

  async function buscarPlantillas() {
    setBusy(true)
    const r = await fetch(`/api/businesses/${businessId}/plantillas?buscar=1`)
    const d = await r.json()
    setTemplates(d.templates ?? [])
    if (d.error) setMsg(d.error)
    setBusy(false)
  }

  async function enviar() {
    const t = templates?.find((x) => x.name === template)
    if (!t || !name.trim()) return
    if (!confirm(`Se le va a enviar a ${count} ${count === 1 ? 'persona' : 'personas'}. WhatsApp cobra cada mensaje. ¿Enviar?`)) return
    setBusy(true)
    setMsg(null)
    const r = await fetch(`/api/businesses/${businessId}/campanas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        template: t.name,
        templateLang: t.language,
        templateVars: t.vars,
        filters: { ...(stage ? { stage } : {}), ...(source ? { source } : {}), ...(idleDays ? { idleDays } : {}) },
      }),
    })
    const d = await r.json()
    if (r.ok) {
      setCampaigns(d.campaigns)
      setName('')
      setMsg(`Listo: sale de a poco a ${d.total} ${d.total === 1 ? 'persona' : 'personas'}.`)
    } else {
      setMsg(d.error ?? 'No se pudo crear la campaña.')
    }
    setBusy(false)
  }

  async function cambiar(id: string, action: 'detener' | 'reanudar') {
    const r = await fetch(`/api/businesses/${businessId}/campanas`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    })
    if (r.ok) setCampaigns((await r.json()).campaigns)
  }

  const chosen = templates?.find((t) => t.name === template)

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold text-white">Campañas</h1>
      <p className="mt-1 text-gray-400">
        Un mensaje a varios clientes de una vez: una promoción, un aviso, o volver a hablarle a quien no vuelve. Sale de a
        poco, no todo junto, para que WhatsApp no limite tu número.
      </p>

      <section className="mt-6 rounded-lg border border-gray-800 p-4">
        <h2 className="font-medium text-white">Nueva campaña</h2>

        <label className="mt-3 flex flex-col gap-1 text-sm text-gray-300">
          Nombre (solo para ti)
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Promo de diciembre"
            maxLength={80}
            className="input"
          />
        </label>

        <div className="mt-3">
          <p className="text-sm text-gray-300">Mensaje</p>
          {templates === null ? (
            <button
              type="button"
              onClick={buscarPlantillas}
              disabled={busy}
              className="mt-2 rounded-md border border-gray-700 px-4 py-2 text-sm text-gray-200 hover:border-amber-500 disabled:opacity-50"
            >
              {busy ? 'Buscando…' : 'Buscar mis plantillas'}
            </button>
          ) : templates.length === 0 ? (
            <p className="mt-2 text-sm text-gray-500">
              No tienes plantillas aprobadas todavía.{' '}
              <Link href={`/panel/${businessId}/seguimiento`} className="text-amber-400">
                Créalas desde Seguimiento
              </Link>
              .
            </p>
          ) : (
            <>
              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                aria-label="Plantilla"
                className="mt-2 w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white"
              >
                <option value="">Elige una plantilla</option>
                {templates.map((t) => (
                  <option key={`${t.name}-${t.language}`} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
              {chosen && <p className="mt-2 rounded bg-gray-900/60 p-2 text-xs text-gray-300">{chosen.body}</p>}
            </>
          )}
        </div>

        <p className="mt-4 text-sm text-gray-300">¿A quién?</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          <select value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Etapa" className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white">
            {STAGES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Canal" className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white">
            {SOURCES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <select value={idleDays} onChange={(e) => setIdleDays(Number(e.target.value))} aria-label="Última conversación" className="w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white">
            {IDLE.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <p className="mt-3 text-sm text-gray-400">
          Le llegaría a <span className="font-medium text-amber-400">{count ?? '…'}</span>{' '}
          {count === 1 ? 'persona' : 'personas'}.
        </p>

        <button
          type="button"
          onClick={enviar}
          disabled={busy || !name.trim() || !chosen || !count}
          className="mt-3 rounded-md bg-amber-500 px-5 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
        >
          Enviar campaña
        </button>
        <p className="mt-2 text-xs text-gray-500">
          WhatsApp le cobra a tu cuenta de Meta cada mensaje de este tipo. Revisa bien a quién le llega antes de enviar.
        </p>
        {msg && <p className="mt-3 text-sm text-gray-300">{msg}</p>}
      </section>

      <section className="mt-6">
        <h2 className="font-medium text-white">Tus campañas</h2>
        {campaigns === null ? (
          <p className="mt-2 text-sm text-gray-500">Cargando…</p>
        ) : campaigns.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Todavía no has enviado ninguna.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {campaigns.map((c) => (
              <li key={c.id} className="rounded-lg border border-gray-800 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium text-gray-100">{c.name}</p>
                  <span className="text-xs text-gray-500">{STATUS_LABEL[c.status] ?? c.status}</span>
                </div>
                <p className="mt-0.5 text-xs text-gray-500">{c.audience}</p>
                <div className="mt-2 flex items-center gap-3 text-xs text-gray-400">
                  <span className="h-1.5 w-32 overflow-hidden rounded-full bg-gray-800">
                    <span
                      className="block h-full rounded-full bg-amber-500"
                      style={{ width: `${c.total ? Math.round((c.sent / c.total) * 100) : 0}%` }}
                    />
                  </span>
                  <span>
                    {c.sent} de {c.total}
                    {c.failed > 0 && <span className="ml-2 text-red-400">{c.failed} con error</span>}
                  </span>
                  {c.status === 'enviando' && (
                    <button onClick={() => cambiar(c.id, 'detener')} className="ml-auto text-gray-500 hover:text-red-400">
                      Detener
                    </button>
                  )}
                  {c.status === 'detenida' && (
                    <button onClick={() => cambiar(c.id, 'reanudar')} className="ml-auto text-gray-500 hover:text-amber-400">
                      Reanudar
                    </button>
                  )}
                </div>
                {c.lastError && <p className="mt-1 text-xs text-red-400">{c.lastError}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
