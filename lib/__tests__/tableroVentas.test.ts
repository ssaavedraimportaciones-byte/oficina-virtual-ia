import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import * as llm from '../llm'
import type { LlmProvider } from '../llm'
import * as whatsapp from '../whatsapp'
import * as email from '../email'
import { runAgentTool } from '../agentTools'
import { addSeller, autoAssign, canAgentMove, getBoard, normalizeSource, setStage } from '../ventas'
import { saveTemplate } from '../plantillas'
import { createBusiness, getBusiness, listProducts, addProduct } from '../store'
import { DEFAULT_WEEK_HOURS } from '../types'

const config = {
  agentName: 'Cami', businessName: 'Tienda Lana', industry: 'Tienda de ropa', description: 'x', goals: 'vender',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

async function setup() {
  const business = await createBusiness(config, 'otro')
  const conv = await prisma.conversation.create({
    data: {
      businessId: business.id,
      channel: 'whatsapp',
      contactName: 'Ana',
      contactHandle: '569' + Math.floor(Math.random() * 1e8),
    },
  })
  const full = (await getBusiness(business.id))!
  return { business: full, conv }
}

function ctx(business: Awaited<ReturnType<typeof setup>>['business'], conv: { id: string; contactHandle: string }) {
  return {
    business,
    conversation: { id: conv.id, contactHandle: conv.contactHandle } as never,
  } as never
}

function fakeLlm() {
  const provider: LlmProvider = {
    id: 'anthropic',
    model: 'fake',
    async complete() {
      return { text: '', toolCalls: [] }
    },
    describeError: () => 'error',
  }
  vi.spyOn(llm, 'getProvider').mockReturnValue(provider)
}

afterEach(() => vi.restoreAllMocks())

describe('canal de adquisición', () => {
  it('entiende cómo lo dice el cliente', () => {
    expect(normalizeSource('los vi por instagram')).toBe('instagram')
    expect(normalizeSource('me recomendó mi prima')).toBe('recomendacion')
    expect(normalizeSource('los busqué en Google')).toBe('google')
    expect(normalizeSource('vi un aviso')).toBe('publicidad')
    expect(normalizeSource('ya soy cliente de antes')).toBe('cliente')
    expect(normalizeSource('   ')).toBeNull()
    expect(normalizeSource('no me acuerdo')).toBe('otro')
  })
})

describe('etapas', () => {
  it('el agente avanza, pero no devuelve a quien ya compró', () => {
    expect(canAgentMove('nuevo', 'calificado')).toBe(true)
    expect(canAgentMove('calificado', 'cotizado')).toBe(true)
    expect(canAgentMove('cotizado', 'calificado')).toBe(false)
    expect(canAgentMove('ganado', 'nuevo')).toBe(false)
    expect(canAgentMove('ganado', 'perdido')).toBe(false)
    expect(canAgentMove('calificado', 'perdido')).toBe(true)
  })

  it('una persona sí puede devolver una tarjeta desde el tablero', async () => {
    const { business, conv } = await setup()
    await setStage(business.id, conv.id, 'ganado')
    expect(await setStage(business.id, conv.id, 'ganado', true)).toBe(true)
    expect(await setStage(business.id, conv.id, 'calificado', true)).toBe(false)
    expect(await setStage(business.id, conv.id, 'calificado')).toBe(true)
    const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })
    expect(row.stage).toBe('calificado')
    expect(row.stageChangedAt).not.toBeNull()
  })

  it('no toca conversaciones de otro negocio', async () => {
    const a = await setup()
    const b = await setup()
    expect(await setStage(a.business.id, b.conv.id, 'ganado')).toBe(false)
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: b.conv.id } })).stage).toBe('nuevo')
  })
})

describe('el agente anota en el tablero', () => {
  it('guarda etapa, canal y resumen sin contárselo al cliente', async () => {
    const { business, conv } = await setup()
    const out = await runAgentTool(ctx(business, conv), 'anotar_en_tablero', {
      etapa: 'cotizado',
      como_nos_conocio: 'los vi en instagram',
      resumen: 'Quiere el chaleco verde talla M.',
    })
    expect(out).toContain('no le menciones esto al cliente')
    const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })
    expect(row.stage).toBe('cotizado')
    expect(row.source).toBe('instagram')
    expect(row.notes).toContain('chaleco verde')
  })

  it('el canal se guarda una sola vez: manda lo primero que dijo', async () => {
    const { business, conv } = await setup()
    await runAgentTool(ctx(business, conv), 'anotar_en_tablero', { etapa: 'calificado', como_nos_conocio: 'instagram' })
    await runAgentTool(ctx(business, conv), 'anotar_en_tablero', { etapa: 'cotizado', como_nos_conocio: 'google' })
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })).source).toBe('instagram')
  })

  it('rechaza etapas que no le corresponden', async () => {
    const { business, conv } = await setup()
    const out = await runAgentTool(ctx(business, conv), 'anotar_en_tablero', { etapa: 'ganado' })
    expect(out).toContain('tiene que ser')
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })).stage).toBe('nuevo')
  })

  it('un pedido cierra la tarjeta solo', async () => {
    const { business, conv } = await setup()
    await prisma.business.update({ where: { id: business.id }, data: { hours: DEFAULT_WEEK_HOURS as never } })
    await addProduct({ businessId: business.id, name: 'Chaleco', price: 24990, stock: null })
    const products = await listProducts(business.id)
    expect(products).toHaveLength(1)
    await runAgentTool(ctx((await getBusiness(business.id))!, conv), 'crear_pedido', {
      nombre_cliente: 'Ana',
      items: [{ producto: 'Chaleco', cantidad: 1 }],
    })
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })).stage).toBe('ganado')
  })
})

describe('vendedores', () => {
  it('reparte al que tiene menos encima y le avisa', async () => {
    const { business, conv } = await setup()
    const uno = await addSeller(business.id, { name: 'Sofía', phone: '+56 9 1111 1111' })
    await addSeller(business.id, { name: 'Pedro' })
    expect(uno.phone).toBe('56911111111')

    // Sofía ya tiene una conversación abierta: le toca a Pedro.
    await prisma.conversation.update({ where: { id: conv.id }, data: { sellerId: uno.id, stage: 'calificado' } })
    const otra = await prisma.conversation.create({
      data: { businessId: business.id, channel: 'whatsapp', contactName: 'Luis', contactHandle: '56999' + Math.floor(Math.random() * 1e6) },
    })
    const pick = await autoAssign(business.id, otra.id)
    expect(pick?.name).toBe('Pedro')
  })

  it('derivar a una persona asigna vendedor y le avisa por plantilla', async () => {
    const { business, conv } = await setup()
    await addSeller(business.id, { name: 'Sofía', phone: '56911111111' })
    const libre = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    const plantilla = vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()
    vi.spyOn(email, 'sendEmail').mockResolvedValue(undefined as never)
    fakeLlm()

    // Sin plantilla elegida: la conversación igual queda asignada y el correo
    // sale, pero a WhatsApp no se le manda nada (Meta lo rechazaría).
    await runAgentTool(ctx(business, conv), 'derivar_a_humano', { motivo: 'Reclamo por un cobro.' })
    const row = await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id }, include: { seller: true } })
    expect(row.agentPaused).toBe(true)
    expect(row.seller?.name).toBe('Sofía')
    expect(libre.mock.calls.filter((c) => c[0] === '56911111111')).toHaveLength(0)
    expect(plantilla).not.toHaveBeenCalled()

    // Con plantilla elegida, el aviso sí sale por WhatsApp.
    await saveTemplate(business.id, 'vendedor', { name: 'aviso_vendedor', language: 'es', vars: 3 })
    const otra = await prisma.conversation.create({
      data: { businessId: business.id, channel: 'whatsapp', contactName: 'Luis', contactHandle: '56988' + Math.floor(Math.random() * 1e6) },
    })
    await runAgentTool(ctx(business, otra), 'derivar_a_humano', { motivo: 'Pide hablar con alguien.' })
    expect(plantilla).toHaveBeenCalledWith(
      '56911111111',
      'aviso_vendedor',
      'es',
      ['Sofía', 'Luis', 'Pide hablar con alguien.'],
      expect.anything(),
    )
  })

  it('sin vendedores cargados, derivar sigue funcionando', async () => {
    const { business, conv } = await setup()
    vi.spyOn(email, 'sendEmail').mockResolvedValue(undefined as never)
    const out = await runAgentTool(ctx(business, conv), 'derivar_a_humano', { motivo: 'Quiere hablar con alguien.' })
    expect(out).toContain('derivada al equipo')
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conv.id } })).sellerId).toBeNull()
  })
})

describe('tablero', () => {
  it('arma columnas, cuenta canales y solo muestra lo propio', async () => {
    const a = await setup()
    const b = await setup()
    await prisma.conversation.update({ where: { id: a.conv.id }, data: { stage: 'calificado', source: 'instagram' } })
    await prisma.conversation.update({ where: { id: b.conv.id }, data: { stage: 'ganado', source: 'google' } })

    const board = await getBoard(a.business.id)
    expect(board.cards).toHaveLength(1)
    expect(board.cards[0]).toMatchObject({ contactName: 'Ana', stage: 'calificado', source: 'instagram' })
    expect(board.sources).toEqual([{ source: 'instagram', label: 'Instagram', count: 1 }])
  })
})
