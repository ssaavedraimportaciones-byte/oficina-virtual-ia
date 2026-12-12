'use client'

import { useCallback, useEffect, useState } from 'react'

type Use = 'recordatorio' | 'vendedor' | 'reactivacion'

interface Choice {
  name: string
  language: string
  vars: number
}
interface Template {
  name: string
  language: string
  category: string
  body: string
  vars: number
}
interface Sample {
  name: string
  body: string
  vars: string[]
}

const USES: { use: Use; label: string; hint: string }[] = [
  {
    use: 'recordatorio',
    label: 'Recordar una hora agendada',
    hint: 'Para las horas tomadas con días de anticipación.',
  },
  {
    use: 'vendedor',
    label: 'Avisarle a quien atiende',
    hint: 'Para que el aviso le llegue aunque no le haya escrito al número del negocio.',
  },
  {
    use: 'reactivacion',
    label: 'Volver a escribirle a un cliente',
    hint: 'Para alguien que no te habla hace rato.',
  },
]

export default function Plantillas({ businessId }: { businessId: string }) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<Partial<Record<Use, Choice>>>({})
  const [samples, setSamples] = useState<Record<string, Sample>>({})
  const [templates, setTemplates] = useState<Template[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    async (buscar = false) => {
      setBusy(true)
      setError(null)
      const r = await fetch(`/api/businesses/${businessId}/plantillas${buscar ? '?buscar=1' : ''}`)
      const d = await r.json()
      setChosen(d.chosen ?? {})
      setSamples(d.samples ?? {})
      if (d.templates) setTemplates(d.templates)
      if (d.error) setError(d.error)
      setBusy(false)
    },
    [businessId],
  )
  useEffect(() => {
    void load()
  }, [load])

  async function crear(use: Use) {
    setBusy(true)
    setError(null)
    const r = await fetch(`/api/businesses/${businessId}/plantillas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ use }),
    })
    const d = await r.json()
    if (d.chosen) setChosen(d.chosen)
    setError(r.ok ? `Plantilla «${d.created}» enviada a Meta. Suele aprobarse en minutos.` : (d.error ?? 'No se pudo crear.'))
    setBusy(false)
  }

  async function pick(use: Use, name: string) {
    const t = templates?.find((x) => x.name === name)
    const r = await fetch(`/api/businesses/${businessId}/plantillas`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ use, template: t ? { name: t.name, language: t.language, vars: t.vars } : null }),
    })
    if (r.ok) setChosen((await r.json()).chosen)
  }

  return (
    <section className="mt-4 rounded-lg border border-gray-800 p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-3 text-left"
        aria-expanded={open}
      >
        <span className="text-xl" aria-hidden="true">
          📨
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-white">Escribir después de 24 horas</span>
          <span className="mt-0.5 block text-sm text-gray-400">
            WhatsApp solo deja escribirle libre a quien te escribió en las últimas 24 horas. Para una hora agendada
            para la otra semana, o para avisarle a tu vendedor, hace falta una plantilla aprobada por Meta.
          </span>
        </span>
        <span className="text-sm text-gray-500">{open ? 'Cerrar' : 'Configurar'}</span>
      </button>

      {open && (
        <div className="mt-4 flex flex-col gap-4 sm:pl-9">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => load(true)}
              disabled={busy}
              className="rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {busy ? 'Buscando…' : 'Buscar mis plantillas'}
            </button>
            {templates && <span className="text-sm text-gray-400">{templates.length} aprobadas</span>}
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}

          {USES.map(({ use, label, hint }) => {
            const sample = samples[use]
            const current = chosen[use]
            return (
              <div key={use} className="rounded-md border border-gray-800 p-3">
                <p className="text-sm font-medium text-gray-100">{label}</p>
                <p className="mt-0.5 text-xs text-gray-500">{hint}</p>

                {templates && templates.length > 0 ? (
                  <select
                    value={current?.name ?? ''}
                    onChange={(e) => pick(use, e.target.value)}
                    aria-label={label}
                    className="mt-2 w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-white"
                  >
                    <option value="">No usar ninguna</option>
                    {templates.map((t) => (
                      <option key={`${t.name}-${t.language}`} value={t.name}>
                        {t.name} ({t.language}, {t.vars} datos)
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="mt-2 text-xs text-gray-500">
                    {current
                      ? `Elegida: ${current.name}`
                      : 'Busca tus plantillas para elegir una, o crea la de abajo en Meta.'}
                  </p>
                )}

                {sample && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-amber-400">¿No tienes ninguna? Crea esta</summary>
                    <div className="mt-2 rounded-md bg-gray-900/60 p-3 text-xs text-gray-300">
                      <p>
                        En Meta Business → WhatsApp → Plantillas de mensaje → Crear. Categoría <b>Utilidad</b>, idioma{' '}
                        <b>Español</b>.
                      </p>
                      <p className="mt-2">
                        Nombre: <code className="text-amber-300">{sample.name}</code>
                      </p>
                      <p className="mt-1">Texto:</p>
                      <p className="mt-1 rounded bg-gray-950 p-2 text-gray-200">{sample.body}</p>
                      <p className="mt-2 text-gray-500">
                        Los {sample.vars.length} datos entre llaves los llenamos nosotros, en este orden:{' '}
                        {sample.vars.join(', ')}.
                      </p>
                      <button
                        type="button"
                        onClick={() => crear(use)}
                        disabled={busy}
                        className="mt-3 rounded-md bg-amber-500 px-4 py-2 text-xs font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
                      >
                        {busy ? 'Creando…' : 'Crearla por mí en Meta'}
                      </button>
                      <p className="mt-2 text-gray-500">
                        La creamos en tu cuenta de Meta con este mismo texto. Meta la revisa (suele tardar minutos) y
                        queda lista para usarse.
                      </p>
                    </div>
                  </details>
                )}
              </div>
            )
          })}
          <p className="text-xs text-gray-500">
            Si no eliges ninguna, nada se rompe: los recordatorios siguen saliendo mientras el cliente te haya escrito
            hace menos de 24 horas, y el aviso a tu vendedor le llega por correo.
          </p>
        </div>
      )}
    </section>
  )
}
