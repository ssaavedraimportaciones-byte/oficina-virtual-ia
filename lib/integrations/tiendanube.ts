import { type CatalogAdapter, type CatalogItem, IntegrationError, toPesos } from './types'

type Localized = string | Record<string, string> | undefined

interface NubeVariant {
  price?: string | number | null
  promotional_price?: string | number | null
  stock?: number | null
  values?: Localized[]
}
interface NubeProduct {
  name?: Localized
  published?: boolean
  variants?: NubeVariant[]
}

/** Tiendanube guarda textos por idioma: {es: "Polera"}. Se prefiere español. */
export function localized(value: Localized): string {
  if (!value) return ''
  if (typeof value === 'string') return value.trim()
  return (value.es ?? value.es_CL ?? Object.values(value)[0] ?? '').trim()
}

/**
 * Tiendanube (Nuvemshop). Credenciales: el ID de la tienda y el token de
 * acceso que entrega la app conectada. Cada variante (talla, color) queda como
 * un producto con su stock; el precio de oferta manda si existe.
 */
export const tiendanube: CatalogAdapter = {
  id: 'tiendanube',
  label: 'Tiendanube',
  async fetchCatalog(credentials, fetchImpl = fetch) {
    const storeId = (credentials.storeId ?? '').trim()
    const token = (credentials.accessToken ?? '').trim()
    if (!/^\d+$/.test(storeId)) throw new IntegrationError('El ID de la tienda de Tiendanube son solo números.')
    if (!token) throw new IntegrationError('Falta el token de acceso de Tiendanube.')

    const items: CatalogItem[] = []
    for (let page = 1; page <= 50; page += 1) {
      let res: Response
      try {
        res = await fetchImpl(`https://api.tiendanube.com/v1/${storeId}/products?per_page=200&page=${page}`, {
          headers: {
            Authentication: `bearer ${token}`,
            'User-Agent': 'ZeroVisto (contacto@zerovistochile.com)',
            Accept: 'application/json',
          },
        })
      } catch {
        throw new IntegrationError('No se pudo conectar con Tiendanube.')
      }
      if (res.status === 401 || res.status === 403) throw new IntegrationError('Tiendanube rechazó el token.')
      // Tiendanube responde 404 al pasar la última página.
      if (res.status === 404 && page > 1) break
      if (!res.ok) throw new IntegrationError(`Tiendanube respondió con un error (${res.status}).`)
      const batch = (await res.json()) as NubeProduct[]
      if (!Array.isArray(batch) || batch.length === 0) break
      for (const p of batch) {
        const base = localized(p.name)
        if (!base) continue
        const variants = p.variants?.length ? p.variants : [{}]
        for (const v of variants) {
          const label = (v.values ?? []).map(localized).filter(Boolean).join(' ')
          const promo = toPesos(v.promotional_price)
          items.push({
            name: label && variants.length > 1 ? `${base} ${label}` : base,
            price: promo > 0 ? promo : toPesos(v.price),
            stock: v.stock === null || v.stock === undefined ? null : Math.max(0, v.stock),
            active: p.published !== false,
          })
        }
      }
      if (batch.length < 200) break
    }
    return items
  },
}
