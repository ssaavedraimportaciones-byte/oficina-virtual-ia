'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'

interface Connection {
  source: string
  label: string
  autoSync: boolean
  lastSyncAt: string | null
  lastError: string | null
  lastSummary: { created: number; updated: number } | null
}
interface Feeds {
  agenda: string
  pedidos: string
  contactos: string
}

function when(iso: string | null): string {
  if (!iso) return 'todavía no'
  return new Date(iso).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })
}

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="mt-2 flex gap-2">
      <input readOnly value={value} className="input min-w-0 flex-1 text-xs" onFocus={(e) => e.target.select()} />
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(value).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
        className="shrink-0 rounded-md border border-gray-700 px-3 text-xs text-gray-300 hover:border-amber-500 hover:text-amber-400"
      >
        {copied ? 'Copiado ✓' : 'Copiar'}
      </button>
    </div>
  )
}

function AgendaProCard({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<{ connected: boolean; locationName: string | null } | null>(null)
  const [open, setOpen] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [locations, setLocations] = useState<{ id: number; name: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/businesses/${businessId}/agendapro`)
      .then((r) => r.json())
      .then(setStatus)
  }, [businessId])

  async function connect(locationId?: number) {
    setBusy(true)
    setError(null)
    const r = await fetch(`/api/businesses/${businessId}/agendapro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, ...(locationId ? { locationId } : {}) }),
    })
    const d = await r.json()
    setBusy(false)
    if (!r.ok) return setError(d.error ?? 'No se pudo conectar.')
    if (d.locations) return setLocations(d.locations)
    setStatus(d)
    setOpen(false)
    setApiKey('')
    setLocations(null)
  }

  async function disconnect() {
    if (!confirm('¿Desconectar AgendaPro? El agente vuelve a usar la agenda de ZeroVisto.')) return
    const r = await fetch(`/api/businesses/${businessId}/agendapro`, { method: 'DELETE' })
    if (r.ok) setStatus(await r.json())
  }

  return (
    <section className="mt-4 rounded-lg border border-gray-800 p-4">
      <h2 className="font-medium text-white">🗓️ AgendaPro</h2>
      <p className="mt-1 text-sm text-gray-400">
        Si ya agendas en AgendaPro, el agente consulta tus horarios reales y deja la reserva allá mismo, con el profesional
        que corresponda. Sin dos agendas.
      </p>
      {status?.connected ? (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm text-gray-200">
            Conectado <span className="ml-1 rounded-full bg-emerald-500/15 px-2 text-xs text-emerald-400">{status.locationName}</span>
          </p>
          <button onClick={disconnect} className="text-xs text-gray-500 hover:text-red-400">
            Desconectar
          </button>
        </div>
      ) : open ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-gray-500">
            En AgendaPro: Configuración → Integraciones → API, crea una clave (empieza con «apk_live_») y pégala aquí. Queda
            guardada cifrada.
          </p>
          <input
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="apk_live_…"
            className="input w-full"
          />
          {locations ? (
            <div className="space-y-1">
              <p className="text-sm text-gray-300">¿Qué local atiende este agente?</p>
              {locations.map((l) => (
                <button
                  key={l.id}
                  disabled={busy}
                  onClick={() => connect(l.id)}
                  className="mr-2 rounded-md border border-gray-700 px-3 py-1.5 text-sm text-gray-200 hover:border-amber-500"
                >
                  {l.name}
                </button>
              ))}
            </div>
          ) : (
            <button
              disabled={busy || apiKey.trim().length < 8}
              onClick={() => connect()}
              className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {busy ? 'Revisando…' : 'Conectar'}
            </button>
          )}
          {error && <p className="text-sm text-red-400">{error}</p>}
        </div>
      ) : (
        status && (
          <button
            onClick={() => setOpen(true)}
            className="mt-3 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400"
          >
            Conectar AgendaPro
          </button>
        )
      )}
    </section>
  )
}

const UPCOMING = [
  { name: 'Plantillas de WhatsApp', why: 'Recordatorios y reactivación fuera de las 24 h' },
  { name: 'Mercado Libre', why: 'Preguntas y stock de tus publicaciones' },
  { name: 'Reservo · Medilink', why: 'Si ya agendas ahí, el agente usa esa agenda' },
  { name: 'Defontana · Nubox · Relbase', why: 'Stock y documentos desde tu ERP' },
  { name: 'Toteat · Fudo', why: 'Carta y pedidos del punto de venta del restaurante' },
  { name: 'HubSpot', why: 'Contactos y negocios al CRM' },
]

export default function IntegracionesPage() {
  const { businessId } = useParams<{ businessId: string }>()
  const [connections, setConnections] = useState<Connection[] | null>(null)
  const [feeds, setFeeds] = useState<Feeds | null>(null)

  const load = useCallback(() => {
    fetch(`/api/businesses/${businessId}/integraciones`)
      .then((r) => r.json())
      .then((d: { connections?: Connection[]; feeds?: Feeds }) => {
        setConnections(d.connections ?? [])
        setFeeds(d.feeds ?? null)
      })
  }, [businessId])
  useEffect(load, [load])

  async function disconnect(source: string) {
    if (!confirm('¿Desenlazar esta tienda? Los productos ya cargados se quedan; solo deja de sincronizar.')) return
    const r = await fetch(`/api/businesses/${businessId}/import?source=${encodeURIComponent(source)}`, { method: 'DELETE' })
    if (r.ok) setConnections((await r.json()).connections)
  }

  async function rotate() {
    if (!confirm('Se generan enlaces nuevos y los anteriores dejan de funcionar. Tendrás que volver a pegarlos. ¿Seguir?')) return
    const r = await fetch(`/api/businesses/${businessId}/integraciones`, { method: 'POST' })
    if (r.ok) setFeeds((await r.json()).feeds)
  }

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <h1 className="text-2xl font-semibold text-white">Integraciones</h1>
      <p className="mt-1 text-gray-400">
        Conecta el agente con lo que ya usas en tu negocio: tu tienda o sistema de stock, tu calendario y tus planillas.
      </p>

      <section className="mt-6 rounded-lg border border-gray-800 p-4">
        <h2 className="font-medium text-white">🛍️ Tienda y stock</h2>
        <p className="mt-1 text-sm text-gray-400">
          Shopify, Bsale, Jumpseller, WooCommerce y Tiendanube. Precios y stock se actualizan solos cada hora: el agente
          nunca ofrece algo que ya se agotó en tu tienda.
        </p>
        {connections && connections.length > 0 ? (
          <ul className="mt-3 divide-y divide-gray-800">
            {connections.map((c) => (
              <li key={c.source} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-100">
                    {c.label}{' '}
                    {c.lastError ? (
                      <span className="ml-1 rounded-full bg-red-500/15 px-2 text-xs text-red-400">con error</span>
                    ) : (
                      <span className="ml-1 rounded-full bg-emerald-500/15 px-2 text-xs text-emerald-400">enlazada</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Última sincronización: {when(c.lastSyncAt)}
                    {c.lastSummary && !c.lastError && ` · ${c.lastSummary.updated + c.lastSummary.created} productos`}
                  </p>
                  {c.lastError && <p className="mt-0.5 text-xs text-red-400">{c.lastError}</p>}
                </div>
                <button onClick={() => disconnect(c.source)} className="shrink-0 text-xs text-gray-500 hover:text-red-400">
                  Desenlazar
                </button>
              </li>
            ))}
          </ul>
        ) : (
          connections && <p className="mt-3 text-sm text-gray-500">Ninguna tienda enlazada todavía.</p>
        )}
        <Link
          href={`/panel/${businessId}/pedidos?conectar=1`}
          className="mt-3 inline-block rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400"
        >
          Conectar una tienda
        </Link>
      </section>

      <AgendaProCard businessId={businessId} />

      {feeds && (
        <>
          <section className="mt-4 rounded-lg border border-gray-800 p-4">
            <h2 className="font-medium text-white">📅 Google Calendar, Outlook o iPhone</h2>
            <p className="mt-1 text-sm text-gray-400">
              Las horas y reservas que toma el agente aparecen en tu calendario. En Google Calendar: «Otros calendarios»
              → «+» → «Desde URL», pega este enlace y listo. Se actualiza solo.
            </p>
            <CopyField value={feeds.agenda} />
          </section>

          <section className="mt-4 rounded-lg border border-gray-800 p-4">
            <h2 className="font-medium text-white">📊 Google Sheets o Excel</h2>
            <p className="mt-1 text-sm text-gray-400">
              Pedidos y contactos en tu planilla, siempre al día. En una hoja de Google Sheets escribe en la celda A1:
            </p>
            <p className="mt-2 text-xs text-gray-500">Pedidos (últimos 6 meses)</p>
            <CopyField value={`=IMPORTDATA("${feeds.pedidos}")`} />
            <p className="mt-3 text-xs text-gray-500">Contactos con su ficha</p>
            <CopyField value={`=IMPORTDATA("${feeds.contactos}")`} />
          </section>

          <p className="mt-3 text-xs text-gray-500">
            Estos enlaces son privados: quien los tenga puede ver tu agenda y pedidos.{' '}
            <button onClick={rotate} className="text-amber-400 hover:underline">
              Generar enlaces nuevos
            </button>{' '}
            si compartiste uno por error.
          </p>
        </>
      )}

      <section className="mt-6 rounded-lg border border-dashed border-gray-800 p-4">
        <h2 className="font-medium text-gray-300">Próximamente</h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {UPCOMING.map((u) => (
            <li key={u.name} className="text-sm">
              <span className="text-gray-200">{u.name}</span>
              <span className="block text-xs text-gray-500">{u.why}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-gray-500">¿Usas otro sistema? Escríbenos y lo priorizamos.</p>
      </section>
    </div>
  )
}
