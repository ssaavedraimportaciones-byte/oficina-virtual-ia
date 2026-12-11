import { type CatalogAdapter, type CatalogItem, IntegrationError, toPesos } from './types'

const BASE = 'https://api.bsale.io/v1'

interface Page<T> {
  items?: T[]
  next?: string
}
interface BsaleVariant {
  id: number
  description?: string
  state?: number
  unlimitedStock?: number
  product?: { name?: string; state?: number }
}
interface BsalePrice {
  variantValueWithTaxes?: number | string
  variant?: { id?: number | string }
}
interface BsaleStock {
  quantityAvailable?: number
  variant?: { id?: number | string }
}

/**
 * Bsale (punto de venta, boletas e inventario muy usado en Chile). El dueño
 * copia su access token (Bsale → Configuración → API / o lo pide a soporte).
 * Se traen variantes con su producto, el precio con IVA de la primera lista
 * de precios activa y el stock disponible sumando todas las sucursales.
 */
export const bsale: CatalogAdapter = {
  id: 'bsale',
  label: 'Bsale',
  async fetchCatalog(credentials, fetchImpl = fetch) {
    const token = (credentials.accessToken ?? '').trim()
    if (!token) throw new IntegrationError('Falta el access token de Bsale.')

    async function all<T>(path: string): Promise<T[]> {
      const out: T[] = []
      for (let offset = 0, n = 0; n < 200; n += 1, offset += 50) {
        const sep = path.includes('?') ? '&' : '?'
        let res: Response
        try {
          res = await fetchImpl(`${BASE}${path}${sep}limit=50&offset=${offset}`, {
            headers: { access_token: token, Accept: 'application/json' },
          })
        } catch {
          throw new IntegrationError('No se pudo conectar con Bsale.')
        }
        if (res.status === 401 || res.status === 403) throw new IntegrationError('Bsale rechazó el access token.')
        if (!res.ok) throw new IntegrationError(`Bsale respondió con un error (${res.status}).`)
        const page = (await res.json()) as Page<T>
        out.push(...(page.items ?? []))
        if (!page.next || (page.items ?? []).length < 50) break
      }
      return out
    }

    const variants = await all<BsaleVariant>('/variants.json?state=0&expand=[product]')
    const lists = await all<{ id: number }>('/price_lists.json?state=0')
    const prices = new Map<string, number>()
    if (lists[0]) {
      for (const d of await all<BsalePrice>(`/price_lists/${lists[0].id}/details.json`)) {
        if (d.variant?.id !== undefined) prices.set(String(d.variant.id), toPesos(d.variantValueWithTaxes))
      }
    }
    const stock = new Map<string, number>()
    for (const s of await all<BsaleStock>('/stocks.json')) {
      const id = s.variant?.id
      if (id === undefined) continue
      stock.set(String(id), (stock.get(String(id)) ?? 0) + Math.max(0, Number(s.quantityAvailable ?? 0)))
    }

    const items: CatalogItem[] = []
    for (const v of variants) {
      const product = (v.product?.name ?? '').trim()
      const desc = (v.description ?? '').trim()
      const name = !product ? desc : !desc || desc.toLowerCase() === product.toLowerCase() ? product : `${product} ${desc}`
      if (!name) continue
      items.push({
        name,
        price: prices.get(String(v.id)) ?? 0,
        stock: v.unlimitedStock ? null : (stock.get(String(v.id)) ?? 0),
        active: (v.state ?? 0) === 0 && (v.product?.state ?? 0) === 0,
      })
    }
    return items
  },
}
