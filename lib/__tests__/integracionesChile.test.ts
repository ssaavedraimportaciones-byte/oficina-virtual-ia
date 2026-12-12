import { afterEach, describe, expect, it, vi } from 'vitest'
import { bsale } from '../integrations/bsale'
import { normalizeShopDomain, nextPageUrl, shopify } from '../integrations/shopify'
import { tiendanube } from '../integrations/tiendanube'
import {
  businessIdForFeed,
  getOrCreateFeedToken,
  listConnections,
  saveConnection,
  syncConnection,
} from '../integrations/connections'
import { buildIcs, csvCell, icsLocal } from '../feeds'
import { prisma } from '../db'
import { createBusiness, listProducts } from '../store'

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init })

afterEach(() => vi.unstubAllGlobals())

describe('Shopify', () => {
  it('normaliza el dominio y rechaza otros hosts', () => {
    expect(normalizeShopDomain('https://MiTienda.myshopify.com/admin')).toBe('mitienda.myshopify.com')
    expect(normalizeShopDomain('mitienda')).toBe('mitienda.myshopify.com')
    expect(() => normalizeShopDomain('evil.com/x?')).toThrow()
  })

  it('lee el header Link para paginar', () => {
    expect(nextPageUrl('<https://a.myshopify.com/x?page_info=1>; rel="next"')).toBe('https://a.myshopify.com/x?page_info=1')
    expect(nextPageUrl('<https://a/x>; rel="previous"')).toBeNull()
  })

  it('trae cada variante con su stock', async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)['X-Shopify-Access-Token']).toBe('shpat_x')
      return json({
        products: [
          { title: 'Polerón', status: 'active', variants: [
            { title: 'S', price: '19990.00', inventory_quantity: 3, inventory_management: 'shopify' },
            { title: 'M', price: '19990.00', inventory_quantity: -2, inventory_management: 'shopify' },
          ] },
          { title: 'Gift card', status: 'active', variants: [{ title: 'Default Title', price: '10000', inventory_management: null }] },
          { title: 'Borrador', status: 'draft', variants: [{ title: 'Default Title', price: '1' }] },
        ],
      })
    })
    const items = await shopify.fetchCatalog({ shopDomain: 'tienda', accessToken: 'shpat_x' }, fetchImpl as never)
    expect(items).toEqual([
      { name: 'Polerón S', price: 19990, stock: 3, active: true },
      { name: 'Polerón M', price: 19990, stock: 0, active: true },
      { name: 'Gift card', price: 10000, stock: null, active: true },
      { name: 'Borrador', price: 1, stock: null, active: false },
    ])
  })

  it('token malo → mensaje claro', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 401 }))
    await expect(shopify.fetchCatalog({ shopDomain: 'tienda', accessToken: 'x' }, fetchImpl as never)).rejects.toThrow(
      /rechazó el token/,
    )
  })
})

describe('Tiendanube', () => {
  it('usa nombres en español, precio de oferta y stock por variante', async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authentication).toBe('bearer tok')
      if (url.includes('&page=2')) return new Response('', { status: 404 })
      return json([
        { name: { es: 'Jeans', pt: 'Calça' }, published: true, variants: [
          { price: '29990.00', promotional_price: '24990.00', stock: 4, values: [{ es: '42' }] },
          { price: '29990.00', promotional_price: null, stock: null, values: [{ es: '44' }] },
        ] },
      ])
    })
    const items = await tiendanube.fetchCatalog({ storeId: '123', accessToken: 'tok' }, fetchImpl as never)
    expect(items).toEqual([
      { name: 'Jeans 42', price: 24990, stock: 4, active: true },
      { name: 'Jeans 44', price: 29990, stock: null, active: true },
    ])
  })
})

describe('Bsale', () => {
  it('cruza variantes, lista de precios con IVA y stock de todas las sucursales', async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).access_token).toBe('bs')
      if (url.includes('/variants.json'))
        return json({ items: [
          { id: 1, description: 'Talla M', state: 0, unlimitedStock: 0, product: { name: 'Polera', state: 0 } },
          { id: 2, description: 'Servicio', state: 0, unlimitedStock: 1, product: { name: 'Servicio', state: 0 } },
        ] })
      if (url.includes('/price_lists.json')) return json({ items: [{ id: 7 }] })
      if (url.includes('/price_lists/7/details.json'))
        return json({ items: [{ variantValueWithTaxes: 9990, variant: { id: '1' } }, { variantValueWithTaxes: 5000, variant: { id: 2 } }] })
      if (url.includes('/stocks.json'))
        return json({ items: [{ quantityAvailable: 2, variant: { id: 1 } }, { quantityAvailable: 3, variant: { id: '1' } }] })
      return new Response('', { status: 404 })
    })
    const items = await bsale.fetchCatalog({ accessToken: 'bs' }, fetchImpl as never)
    expect(items).toEqual([
      { name: 'Polera Talla M', price: 9990, stock: 5, active: true },
      { name: 'Servicio', price: 5000, stock: null, active: true },
    ])
  })
})

const config = {
  agentName: 'Cami', businessName: 'Tienda Lana', industry: 'Tienda', description: 'x', goals: 'y',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

describe('tienda enlazada', () => {
  it('se guarda cifrada y se resincroniza sola (stock al día)', async () => {
    const business = await createBusiness(config, 'otro')
    let stock = 5
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json({ products: [{ title: 'Chaleco', status: 'active', variants: [{ title: 'Default Title', price: '24990', inventory_quantity: stock, inventory_management: 'shopify' }] }] }),
      ),
    )
    await saveConnection(business.id, 'shopify', { shopDomain: 'lana', accessToken: 'shpat_secret' }, { total: 1, created: 1, updated: 0, skipped: 0 })
    const [conn] = await listConnections(business.id)
    expect(conn).toMatchObject({ source: 'shopify', label: 'Shopify', lastError: null })
    expect(JSON.stringify(conn)).not.toContain('shpat_secret')

    stock = 0
    // Se sincroniza la conexión de ESTE negocio (syncDueConnections recorre
    // las de todos, y en la batería de pruebas hay varias).
    const row = await prisma.catalogConnection.findFirstOrThrow({ where: { businessId: business.id } })
    await syncConnection(row.id)
    const [chaleco] = (await listProducts(business.id)).filter((p) => p.name === 'Chaleco')
    expect(chaleco.stock).toBe(0)
  })
})

describe('enlaces privados (Calendar / Sheets)', () => {
  it('la clave identifica al negocio y se puede rotar', async () => {
    const business = await createBusiness(config, 'otro')
    const t1 = await getOrCreateFeedToken(business.id)
    expect(await getOrCreateFeedToken(business.id)).toBe(t1)
    expect(await businessIdForFeed(t1)).toBe(business.id)
    const t2 = await getOrCreateFeedToken(business.id, true)
    expect(t2).not.toBe(t1)
    expect(await businessIdForFeed(t1)).toBeNull()
    expect(await businessIdForFeed('corta')).toBeNull()
  })

  it('arma un .ics válido con hora local', () => {
    expect(icsLocal('2026-12-12T23:30', 60)).toBe('20261213T003000')
    const ics = buildIcs('Agenda', [
      { uid: 'h1', startsAt: '2026-12-12T11:00', durationMinutes: 45, summary: 'Corte, lavado', description: 'Ana\nfono' },
    ])
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('DTSTART;TZID=America/Santiago:20261212T110000')
    expect(ics).toContain('DTEND;TZID=America/Santiago:20261212T114500')
    expect(ics).toContain('SUMMARY:Corte\\, lavado')
    expect(ics).toContain('DESCRIPTION:Ana\\nfono')
  })

  it('el CSV no deja pasar fórmulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('Ana, la de la esquina')).toBe('"Ana, la de la esquina"')
    expect(csvCell(24990)).toBe('24990')
  })
})
