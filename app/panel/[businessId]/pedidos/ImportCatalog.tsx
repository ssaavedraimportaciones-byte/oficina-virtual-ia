'use client'

import { useEffect, useRef, useState } from 'react'

type Source = 'shopify' | 'bsale' | 'jumpseller' | 'woocommerce' | 'tiendanube'

const LABEL: Record<Source, string> = {
  shopify: 'Shopify',
  bsale: 'Bsale',
  jumpseller: 'Jumpseller',
  woocommerce: 'WooCommerce',
  tiendanube: 'Tiendanube',
}

const FIELDS: Record<Source, { key: string; label: string; placeholder: string; password?: boolean }[]> = {
  woocommerce: [
    { key: 'storeUrl', label: 'Dirección de la tienda', placeholder: 'https://mitienda.cl' },
    { key: 'consumerKey', label: 'Consumer Key', placeholder: 'ck_…' },
    { key: 'consumerSecret', label: 'Consumer Secret', placeholder: 'cs_…', password: true },
  ],
  jumpseller: [
    { key: 'login', label: 'Email de la cuenta', placeholder: 'tu@correo.cl' },
    { key: 'authToken', label: 'API token', placeholder: 'tu token', password: true },
  ],
  shopify: [
    { key: 'shopDomain', label: 'Dirección .myshopify.com', placeholder: 'mitienda.myshopify.com' },
    { key: 'accessToken', label: 'Token de la API de administración', placeholder: 'shpat_…', password: true },
  ],
  bsale: [{ key: 'accessToken', label: 'Access token de Bsale', placeholder: 'tu access token', password: true }],
  tiendanube: [
    { key: 'storeId', label: 'ID de la tienda', placeholder: '1234567' },
    { key: 'accessToken', label: 'Token de acceso', placeholder: 'tu token', password: true },
  ],
}

const HELP: Record<Source, string> = {
  woocommerce: 'En tu tienda: WooCommerce → Ajustes → Avanzado → API REST → «Añadir clave», con permiso de solo lectura.',
  jumpseller: 'En Jumpseller: Cuenta → API. Copia tu email y el authtoken.',
  shopify:
    'En Shopify: Configuración → Apps y canales de venta → Desarrollar apps → Crear app. En permisos de la API de administración marca solo lectura de productos e inventario, instala la app y copia el token (shpat_…).',
  bsale: 'En Bsale: Configuración → Integraciones / API copia el access token (si no lo ves, pídelo al soporte de Bsale). Trae precios con IVA y el stock de todas tus sucursales.',
  tiendanube: 'El ID de la tienda aparece en la dirección de tu administrador. El token lo entrega la app conectada a tu Tiendanube.',
}

export default function ImportCatalog({ businessId, onImported }: { businessId: string; onImported: () => void }) {
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<Source>('shopify')
  const [keepSynced, setKeepSynced] = useState(true)
  const [creds, setCreds] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  // Desde Integraciones → «Conectar una tienda» llega con ?conectar=1: se abre solo.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('conectar') === '1') {
      setOpen(true)
      setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    }
  }, [])

  function pick(next: Source) {
    setSource(next)
    setCreds({})
    setError(null)
    setDone(null)
  }

  async function run(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const res = await fetch(`/api/businesses/${businessId}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, credentials: creds, keepSynced }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'No se pudo importar.')
      } else {
        const s = data.summary
        setDone(
          `Listo: ${s.created} nuevo${s.created === 1 ? '' : 's'} y ${s.updated} actualizado${s.updated === 1 ? '' : 's'}.` +
            (keepSynced ? ' Queda enlazada: precios y stock se actualizan solos cada hora.' : ''),
        )
        setCreds({})
        onImported()
      }
    } catch {
      setError('No se pudo conectar. Revisa los datos e inténtalo de nuevo.')
    }
    setBusy(false)
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-3 block text-xs text-gray-500 hover:text-amber-400">
        ¿Usas Shopify, Bsale, Jumpseller, WooCommerce o Tiendanube? Conéctalo y el stock se mantiene al día solo →
      </button>
    )
  }

  return (
    <div ref={box} className="mt-4 scroll-mt-20 rounded-md border border-gray-800 bg-gray-900/40 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-200">Importar desde tu tienda</h3>
        <button onClick={() => setOpen(false)} className="text-xs text-gray-500 hover:text-gray-300">
          Cerrar
        </button>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        Trae tus productos, precios y stock. Actualiza los que ya tengas (por nombre) y agrega los nuevos, sin
        borrar lo que cargaste a mano. Si la dejas enlazada, las credenciales se guardan cifradas y se resincroniza
        cada hora.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {(Object.keys(LABEL) as Source[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => pick(s)}
            className={`rounded-md border px-3 py-1.5 text-xs ${
              source === s ? 'border-amber-500 text-amber-400' : 'border-gray-700 text-gray-400 hover:border-gray-600'
            }`}
          >
            {LABEL[s]}
          </button>
        ))}
      </div>

      <form onSubmit={run} className="mt-3 flex flex-col gap-3">
        {FIELDS[source].map((f) => (
          <label key={f.key} className="flex flex-col gap-1">
            <span className="text-xs text-gray-400">{f.label}</span>
            <input
              required
              type={f.password ? 'password' : 'text'}
              value={creds[f.key] ?? ''}
              onChange={(e) => setCreds((c) => ({ ...c, [f.key]: e.target.value }))}
              placeholder={f.placeholder}
              className="input"
            />
          </label>
        ))}
        <p className="text-xs text-gray-600">{HELP[source]}</p>
        <label className="flex items-center gap-2 text-xs text-gray-300">
          <input type="checkbox" checked={keepSynced} onChange={(e) => setKeepSynced(e.target.checked)} />
          Dejarla enlazada y actualizar precios y stock cada hora
        </label>
        <div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-amber-500 px-5 py-2 text-sm font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {busy ? 'Importando…' : 'Importar catálogo'}
          </button>
        </div>
      </form>

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      {done && <p className="mt-3 text-sm text-success">{done}</p>}
    </div>
  )
}
