import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'crypto'
import { prisma } from '../db'
import * as llm from '../llm'
import type { LlmProvider, LlmRequest } from '../llm'
import * as whatsapp from '../whatsapp'
import {
  appointmentReminderText,
  followUpSystemPrompt,
  inSendingHours,
  minutesUntilLocal,
  parseFollowUp,
  runFollowUps,
  unpaidOrderText,
} from '../followUps'
import { createBusiness } from '../store'

// 15:00 en Santiago (verano, UTC-3).
const NOW = new Date('2026-12-11T18:00:00Z')
const ago = (min: number) => new Date(NOW.getTime() - min * 60 * 1000)

const config = {
  agentName: 'Cami', businessName: 'Tienda Lana', industry: 'Tienda de ropa', description: 'x', goals: 'vender',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

function fakeLlm(text: string) {
  const requests: LlmRequest[] = []
  const provider: LlmProvider = {
    id: 'anthropic',
    model: 'fake',
    async complete(r) {
      requests.push(r)
      return { text, toolCalls: [] }
    },
    describeError: () => 'error',
  }
  vi.spyOn(llm, 'getProvider').mockReturnValue(provider)
  return requests
}

async function setup(opts: { offer?: string } = {}) {
  const business = await createBusiness(config, 'otro')
  await prisma.business.update({
    where: { id: business.id },
    data: { followUpsEnabled: true, followUpDelayMinutes: 120, followUpOffer: opts.offer ?? '' },
  })
  const handle = '569' + Math.floor(Math.random() * 1e8)
  const conv = await prisma.conversation.create({
    data: { businessId: business.id, channel: 'whatsapp', contactName: 'Ana', contactHandle: handle, updatedAt: ago(180) },
  })
  return { business, conv, handle }
}

async function say(conversationId: string, sender: string, text: string, minutesAgo: number) {
  await prisma.message.create({ data: { conversationId, sender, text, timestamp: ago(minutesAgo) } })
}

afterEach(() => vi.restoreAllMocks())

describe('seguimiento: piezas', () => {
  it('solo escribe en horario decente', () => {
    expect(inSendingHours(NOW)).toBe(true)
    expect(inSendingHours(new Date('2026-12-11T03:00:00Z'))).toBe(false) // 00:00 en Chile
  })

  it('calcula minutos hasta una hora local', () => {
    expect(minutesUntilLocal('2026-12-11T17:30', NOW)).toBe(150)
  })

  it('sin incentivo cargado prohíbe ofrecer descuentos', () => {
    const b = { config } as never
    expect(followUpSystemPrompt(b, '', [])).toContain('NO ofrezcas descuentos')
    expect(followUpSystemPrompt(b, '10% pagando hoy', [])).toContain('tal cual, sin cambiarlo ni agrandarlo: 10% pagando hoy')
  })

  it('"NO" del modelo = no se retoma; el resto se limpia de voseo', () => {
    expect(parseFollowUp('NO')).toBeNull()
    expect(parseFollowUp(' no. ')).toBeNull()
    expect(parseFollowUp('"¿Querés que te la reserve?"')).toBe('¿Quieres que te la reserve?')
  })

  it('textos de recordatorio', () => {
    expect(unpaidOrderText({ total: 25990, paymentLink: 'https://mp/x', paymentDeadline: null })).toContain('$25.990')
    expect(
      appointmentReminderText({ serviceName: 'Corte', startsAt: '2026-12-11T17:30', professionalName: 'Feña' }, '2026-12-11'),
    ).toContain('Corte con Feña hoy a las 17:30')
  })
})

describe('seguimiento: corrida', () => {
  it('retoma a quien preguntó y no volvió, una sola vez', { timeout: 40000 }, async () => {
    const { conv, handle } = await setup()
    await say(conv.id, 'contact', '¿tienen el chaleco verde en talla M?', 200)
    await say(conv.id, 'agent', 'Sí, a $24.990. ¿Te lo separo?', 199)
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    const requests = fakeLlm('¡Hola Ana! ¿Te separo el chaleco verde talla M?')

    await runFollowUps(NOW)
    const mine = sent.mock.calls.filter((c) => c[0] === handle)
    expect(mine).toHaveLength(1)
    expect(mine[0][1]).toContain('chaleco verde')
    expect(requests.at(-1)!.messages[0]).toMatchObject({ text: expect.stringContaining('Cliente: ¿tienen el chaleco') })

    await runFollowUps(new Date(NOW.getTime() + 60 * 60 * 1000))
    expect(sent.mock.calls.filter((c) => c[0] === handle)).toHaveLength(1)
  })

  it('no retoma si el modelo ve que la conversación terminó', async () => {
    const { conv, handle } = await setup()
    await say(conv.id, 'contact', 'gracias, nada más', 200)
    await say(conv.id, 'agent', '¡De nada! Que estés bien', 199)
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    fakeLlm('NO')
    await runFollowUps(NOW)
    expect(sent.mock.calls.filter((c) => c[0] === handle)).toHaveLength(0)
  })

  it('no retoma antes del tiempo de espera ni fuera de la ventana de 24 h', async () => {
    const a = await setup()
    await say(a.conv.id, 'contact', 'hola precio?', 40)
    await say(a.conv.id, 'agent', '$10.000', 39)
    await prisma.conversation.update({ where: { id: a.conv.id }, data: { updatedAt: ago(39) } })
    const b = await setup()
    await say(b.conv.id, 'contact', 'hola precio?', 25 * 60)
    await say(b.conv.id, 'agent', '$10.000', 25 * 60 - 1)
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    fakeLlm('¿Te animas?')
    await runFollowUps(NOW)
    const to = sent.mock.calls.map((c) => c[0])
    expect(to).not.toContain(a.handle)
    expect(to).not.toContain(b.handle)
  })

  it('recuerda un pedido sin pagar (carrito abandonado) con el link', async () => {
    const { business, conv, handle } = await setup()
    await say(conv.id, 'contact', 'quiero el chaleco', 40)
    await prisma.order.create({
      data: {
        id: randomUUID(), businessId: business.id, conversationId: conv.id, contactName: 'Ana', contactHandle: handle,
        total: 24990, paymentStatus: 'esperando', paymentLink: 'https://mpago.la/abc',
        paymentDeadline: new Date(NOW.getTime() + 30 * 60 * 1000), createdAt: ago(30),
      },
    })
    await say(conv.id, 'agent', 'Listo, te dejé el link', 29)
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    fakeLlm('NO')
    await runFollowUps(NOW)
    const mine = sent.mock.calls.filter((c) => c[0] === handle)
    expect(mine).toHaveLength(1)
    expect(mine[0][1]).toContain('https://mpago.la/abc')
  })

  it('recuerda la hora agendada dentro de la ventana', { timeout: 40000 }, async () => {
    const { business, conv, handle } = await setup()
    await prisma.business.update({ where: { id: business.id }, data: { followUpsEnabled: false } })
    await say(conv.id, 'contact', 'agéndame mañana', 60)
    await prisma.appointment.create({
      data: {
        businessId: business.id, conversationId: conv.id, serviceName: 'Manicure', contactName: 'Ana',
        contactHandle: handle, startsAt: '2026-12-12T11:00', durationMinutes: 60,
      },
    })
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    await runFollowUps(NOW)
    await runFollowUps(new Date(NOW.getTime() + 20 * 60 * 1000))
    const mine = sent.mock.calls.filter((c) => c[0] === handle)
    expect(mine).toHaveLength(1)
    expect(mine[0][1]).toContain('Manicure mañana a las 11:00')
  })
})
