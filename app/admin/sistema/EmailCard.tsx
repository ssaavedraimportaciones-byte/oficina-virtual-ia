'use client'

import { useState } from 'react'

interface Result {
  ok: boolean
  message: string
  detail?: string
  host?: string
  port?: number
  user?: string
}

/**
 * Prueba el correo saliente (Zoho): conecta con el servidor SMTP y manda un
 * correo de prueba a tu casilla. Si falla, dice qué arreglar y en qué pantalla.
 */
export default function EmailCard() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  async function test() {
    setBusy(true)
    setResult(null)
    const res = await fetch('/api/admin/email-test', { method: 'POST' })
    const data = (await res.json().catch(() => null)) as (Partial<Result> & { error?: string }) | null
    setBusy(false)
    setResult(data && typeof data.ok === 'boolean' && data.message ? (data as Result) : { ok: false, message: data?.error ?? 'No se pudo hacer la prueba.' })
  }

  return (
    <section
      className={`rounded-lg border p-6 ${
        result ? (result.ok ? 'border-emerald-900/70 bg-emerald-950/15' : 'border-red-900/70 bg-red-950/15') : 'border-gray-800'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="font-medium text-white">Correo (Zoho)</h2>
          <p className="mt-1 text-sm text-gray-400">
            Los correos de recuperar contraseña, derivaciones e informe mensual salen por Zoho. Prueba la conexión: te
            llega un correo de prueba a tu casilla.
          </p>
        </div>
        <button
          onClick={test}
          disabled={busy}
          className="shrink-0 rounded-md bg-amber-500 px-4 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {busy ? 'Probando…' : 'Probar correo'}
        </button>
      </div>
      {result && (
        <div className="mt-4 text-sm">
          <p className={result.ok ? 'text-emerald-400' : 'text-red-300'}>{result.message}</p>
          {result.detail && <p className="mt-2 break-all font-mono text-xs text-gray-500">Respuesta del servidor: {result.detail}</p>}
          {result.host && (
            <p className="mt-1 font-mono text-xs text-gray-500">
              {result.host}:{result.port} · {result.user ?? 'sin usuario'}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
