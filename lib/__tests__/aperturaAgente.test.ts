import { describe, expect, it } from 'vitest'
import { buildSystemPrompt } from '../agentPrompt'
import { addProduct, createBusiness, listProducts, updateProduct } from '../store'

const config = {
  agentName: 'Rodri', businessName: 'Pancho Rodante', industry: 'Food truck', description: 'x', goals: 'y',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}
const p = (name: string, price: number, extra: Record<string, unknown> = {}) =>
  ({ id: name, businessId: 'b', name, price, stock: null, active: true, imageVersion: null, ...extra })

describe('cómo parte el agente la conversación', () => {
  it('trae las reglas de apertura y de pedidos complejos', () => {
    const prompt = buildSystemPrompt(config, [], [], [p('Completo', 2900)], [], [], { paymentsEnabled: false })
    expect(prompt).toContain('# Cómo partir la conversación')
    expect(prompt).toContain('Nunca contestes solo "¿en qué te ayudo?"')
    expect(prompt).toContain('# Pedidos y preguntas complejas')
    expect(prompt).toContain('Alergias, dietas o ingredientes')
  })

  it('al mostrar la carta pide ordenarla por categorías, no elegir productos al azar', () => {
    const prompt = buildSystemPrompt(config, [], [], [p('Completo', 2900)], [], [], { paymentsEnabled: false })
    expect(prompt).toContain('ordenado por categorías')
    expect(prompt).toContain('Nunca elijas tres productos al azar')
  })

  it('con ofertas del día marcadas las nombra primero', () => {
    const prompt = buildSystemPrompt(
      config, [], [], [p('Completo', 2900), p('Combo Rodante', 7300, { featured: true })], [], [],
      { paymentsEnabled: false },
    )
    expect(prompt).toContain('⭐ OFERTA DEL DÍA')
    expect(prompt).toContain('Ofertas del día (nómbralas primero): Combo Rodante ($7.300).')
  })

  it('sin ofertas marcadas, prohíbe inventarlas', () => {
    const prompt = buildSystemPrompt(config, [], [], [p('Completo', 2900)], [], [], { paymentsEnabled: false })
    expect(prompt).toContain('no inventes ofertas, descuentos ni promociones')
  })

  it('una oferta agotada no se anuncia', () => {
    const prompt = buildSystemPrompt(
      config, [], [], [p('Combo', 7300, { featured: true, stock: 0 })], [], [], { paymentsEnabled: false },
    )
    expect(prompt).not.toContain('Ofertas del día (nómbralas primero)')
  })
})

describe('oferta del día en el catálogo', () => {
  it('se marca y se desmarca por producto', async () => {
    const business = await createBusiness(
      { agentName: 'A', businessName: 'Oferta test', industry: 'Food truck', description: 'x', goals: 'y', tone: 'cercano', channels: ['whatsapp'], configuredAt: new Date().toISOString() },
      'gastronomia',
    )
    {
      const product = await addProduct({ businessId: business.id, name: 'Combo', price: 5000, stock: null })
      expect(product.featured).toBe(false)
      await updateProduct(product.id, { featured: true })
      expect((await listProducts(business.id))[0].featured).toBe(true)
      await updateProduct(product.id, { featured: false })
      expect((await listProducts(business.id))[0].featured).toBe(false)
    }
  })
})
