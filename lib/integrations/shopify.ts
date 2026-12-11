import { type CatalogAdapter, type CatalogItem, IntegrationError, toPesos } from './types'

interface ShopifyVariant {
  title?: string
  price?: string | number
  inventory_quantity?: number | null
  inventory_management?: string | null
}
interface ShopifyProduct {
  title?: string
  status?: string
  variants?: ShopifyVariant[]
}

const API_VERSION = '2024-10'

/** "mitienda", "mitienda.myshopify.com" o "https://mitienda.myshopify.com/admin" → "mitienda.myshopify.com". */
export function normalizeShopDomain(raw: string): string {
  const host = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
  const shop = host.endsWith('.myshopify.com') ? host : `${host}.myshopify.com`
  // Solo dominios *.myshopify.com: el servidor no consulta direcciones arbitrarias.
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    throw new IntegrationError('Escribe la dirección .myshopify.com de tu tienda (ej: mitienda.myshopify.com).')
  }
  return shop
}

/** Siguiente página del header Link de Shopify (paginación por cursor). */
export function nextPageUrl(link: string | null): string | null {
  if (!link) return null
  const m = link.split(',').find((p) => p.includes('rel="next"'))?.match(/<([^>]+)>/)
  return m ? m[1] : null
}

/**
 * Shopify. El dueño crea una "app personalizada" en su tienda (Configuración →
 * Apps → Desarrollar apps) con permiso de solo lectura de productos e
 * inventario, y pega el token de la API de administración (shpat_…).
 * Cada variante (talla, color) queda como un producto con su stock.
 */
export const shopify: CatalogAdapter = {
  id: 'shopify',
  label: 'Shopify',
  async fetchCatalog(credentials, fetchImpl = fetch) {
    const shop = normalizeShopDomain(credentials.shopDomain ?? '')
    const token = (credentials.accessToken ?? '').trim()
    if (!token) throw new IntegrationError('Falta el token de acceso de Shopify (shpat_…).')

    const items: CatalogItem[] = []
    let url: string | null =
      `https://${shop}/admin/api/${API_VERSION}/products.json?limit=250&fields=title,status,variants`
    for (let page = 0; url && page < 40; page += 1) {
      if (new URL(url).hostname !== shop) break
      let res: Response
      try {
        res = await fetchImpl(url, { headers: { 'X-Shopify-Access-Token': token, Accept: 'application/json' } })
      } catch {
        throw new IntegrationError('No se pudo conectar con Shopify.')
      }
      if (res.status === 401 || res.status === 403) {
        throw new IntegrationError('Shopify rechazó el token. Revisa que la app tenga permiso de leer productos e inventario.')
      }
      if (res.status === 404) throw new IntegrationError('No encontramos esa tienda en Shopify.')
      if (!res.ok) throw new IntegrationError(`Shopify respondió con un error (${res.status}).`)
      const data = (await res.json()) as { products?: ShopifyProduct[] }
      for (const p of data.products ?? []) {
        const title = (p.title ?? '').trim()
        if (!title) continue
        const variants = p.variants?.length ? p.variants : [{}]
        for (const v of variants) {
          const vt = (v.title ?? '').trim()
          const name = !vt || vt === 'Default Title' || variants.length === 1 ? title : `${title} ${vt}`
          items.push({
            name,
            price: toPesos(v.price),
            stock: v.inventory_management ? Math.max(0, v.inventory_quantity ?? 0) : null,
            active: p.status === undefined || p.status === 'active',
          })
        }
      }
      url = nextPageUrl(res.headers.get('link'))
    }
    return items
  },
}
