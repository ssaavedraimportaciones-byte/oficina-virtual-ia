import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'crypto'
import { prisma } from '../db'
import * as llm from '../llm'
import type { LlmProvider } from '../llm'
import * as notifications from '../notifications'
import * as store from '../store'
import * as whatsapp from '../whatsapp'
import { AI_DOWN_REPLY, RATE_LIMIT_REPLY, handleIncomingMessage } from '../agentPipeline'
import { NOTES_EVERY_N_MESSAGES, notesDue } from '../contactNotes'
import { pickEffort } from '../agentEngine'
import { listLlmErrors, recordLlmError } from '../llmLog'
import { listPending } from '../pendingReplies'
import {
  HANDOFF_SLA_REPLY,
  countUnattendedHandoffs,
  resumeStalePauses,
  retryDegradedAi,
  retryPendingReplies,
  runHandoffSla,
} from '../pipelineRecovery'
import { locationText, orderText } from '../whatsappInbound'
import type { Business, Message } from '../types'

const ORIGINAL = { ...process.env }

async function newBusiness(): Promise<Business> {
  return store.createBusiness(
    { agentName: 'A', businessName: 'Negocio robusto', industry: 'i', description: 'd', goals: 'g', tone: 'cercano', channels: ['whatsapp'], configuredAt: '' },
    'manicura',
  )
}

const incoming = (business: Business, handle: string, text: string) => ({
  business, channel: 'whatsapp' as const, contactHandle: handle, contactName: 'Ana', text, externalId: randomUUID(),
})

afterEach(() => {
  process.env = { ...ORIGINAL }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('envío a WhatsApp', () => {
  it('parte los textos de más de 4096 caracteres sin perder nada', () => {
    expect(whatsapp.splitWhatsAppText('hola')).toEqual(['hola'])
    const long = Array.from({ length: 900 }, (_, i) => `Línea número ${i} con algo de texto.`).join('\n')
    const chunks = whatsapp.splitWhatsAppText(long)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((c) => c.length <= whatsapp.WHATSAPP_MAX_TEXT)).toBe(true)
    expect(chunks.join('\n').replace(/\s+/g, ' ')).toBe(long.replace(/\s+/g, ' '))
    // sin espacios ni saltos igual corta (no se queda en un ciclo)
    expect(whatsapp.splitWhatsAppText('x'.repeat(9000)).length).toBe(3)
  })

  it('traduce los errores de Meta: 131047 = fuera de las 24 h', () => {
    const raw = JSON.stringify({ error: { code: 131047, message: 'Re-engagement message' } })
    expect(whatsapp.describeWhatsAppError(400, raw)).toContain('24 horas')
    expect(whatsapp.describeWhatsAppError(400, raw)).toContain('131047')
    expect(whatsapp.describeWhatsAppError(500, 'no es json')).toContain('500')
  })

  it('reintenta ante 5xx y devuelve el wamid; un 400 no se reintenta', async () => {
    const ok = () => new Response(JSON.stringify({ messages: [{ id: 'wamid.ABC' }] }), { status: 200 })
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('boom', { status: 503 })).mockResolvedValueOnce(ok())
    vi.stubGlobal('fetch', fetchMock)
    const creds = { whatsappPhoneNumberId: '123', whatsappAccessToken: 'tok', instagramPageId: null, instagramAccessToken: null }
    expect(await whatsapp.sendWhatsAppMessageWithId('56911111111', 'hola', creds)).toBe('wamid.ABC')
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const bad = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 131047 } }), { status: 400 }))
    vi.stubGlobal('fetch', bad)
    await expect(whatsapp.sendWhatsAppMessageWithId('56911111111', 'hola', creds)).rejects.toThrow('24 horas')
    expect(bad).toHaveBeenCalledTimes(1)
  })
})

describe('mensajes que no son texto', () => {
  it('la ubicación llega con dirección, coordenadas y enlace al mapa', () => {
    const text = locationText({ latitude: -33.45, longitude: -70.66, name: 'Casa', address: 'Av. Siempre Viva 742' })
    expect(text).toContain('Av. Siempre Viva 742')
    expect(text).toContain('-33.45, -70.66')
    expect(text).toContain('maps.google.com')
    expect(locationText({})).toBe('[El contacto compartió su ubicación]')
  })

  it('el pedido del catálogo lista ítems y cantidades', () => {
    const text = orderText({ product_items: [{ product_retailer_id: 'SKU1', quantity: 2, item_price: 3500, currency: 'CLP' }], text: 'sin cebolla' })
    expect(text).toContain('2 x SKU1 a 3500 CLP')
    expect(text).toContain('sin cebolla')
  })
})

describe('esfuerzo del modelo', () => {
  const msg = (text: string): Message[] => [{ id: '1', sender: 'contact', text, timestamp: '' }]
  it('bajo para saludos y preguntas simples; medio para reservas, pedidos y reclamos', () => {
    expect(pickEffort(msg('hola'))).toBe('low')
    expect(pickEffort(msg('gracias!'))).toBe('low')
    expect(pickEffort(msg('quiero reservar una hora para mañana'))).toBe('medium')
    expect(pickEffort(msg('hola, tengo un reclamo por mi pedido'))).toBe('medium')
    expect(pickEffort(msg('hola ' + 'a'.repeat(100)))).toBe('medium')
    expect(pickEffort([])).toBe('medium')
  })
})

describe('ficha del contacto', () => {
  it('se arma en el primer mensaje y después solo cada N mensajes del cliente', () => {
    expect(notesDue('', 1)).toBe(true)
    expect(notesDue('- algo', 1)).toBe(false)
    expect(notesDue('- algo', NOTES_EVERY_N_MESSAGES)).toBe(true)
    expect(notesDue('- algo', NOTES_EVERY_N_MESSAGES + 1)).toBe(false)
  })
})

describe('proveedor de IA', () => {
  it('decide cuándo vale la pena probar con el otro proveedor', () => {
    expect(llm.shouldFallback(Object.assign(new Error('x'), { status: 529 }))).toBe(true)
    expect(llm.shouldFallback(Object.assign(new Error('x'), { status: 429 }))).toBe(true)
    expect(llm.shouldFallback(new Error('fetch failed'))).toBe(true)
    expect(llm.shouldFallback(new Error('Your credit balance is too low'))).toBe(true)
    expect(llm.shouldFallback(Object.assign(new Error('bad request'), { status: 400 }))).toBe(false)
  })

  it('sin segundo proveedor configurado, el error original sale tal cual', async () => {
    delete process.env.OPENAI_API_KEY
    delete process.env.OPENAI_BASE_URL
    llm.resetProvider()
    const primary = { id: 'anthropic', model: 'm', complete: vi.fn().mockRejectedValue(new Error('caído')), describeError: () => '' } as LlmProvider
    await expect(llm.completeWithFallback({ system: 's', messages: [], maxTokens: 10 }, primary)).rejects.toThrow('caído')
  })
})

describe('bitácora de errores de la IA', () => {
  it('no pierde entradas cuando fallan varias a la vez', async () => {
    await prisma.platformSetting.deleteMany({ where: { key: 'llm_error_log' } })
    const business = await newBusiness()
    await Promise.all(Array.from({ length: 6 }, (_, i) => recordLlmError(business.id, { status: 503 }, `fallo ${i}`)))
    const reasons = (await listLlmErrors()).map((e) => e.reason).sort()
    expect(reasons).toEqual(Array.from({ length: 6 }, (_, i) => `fallo ${i}`))
  })
})

describe('el pipeline del agente', () => {
  let complete: ReturnType<typeof vi.fn>

  beforeEach(() => {
    complete = vi.fn().mockResolvedValue({ text: 'respuesta de la IA', toolCalls: [] })
    vi.spyOn(llm, 'getProvider').mockReturnValue({ id: 'anthropic', model: 'fake', complete, describeError: () => 'e' } as LlmProvider)
    vi.spyOn(notifications, 'notifyNewConversation').mockResolvedValue()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('frena a quien escribe sin parar, antes de llamar a la IA, y avisa una sola vez', async () => {
    process.env.AGENT_CONTACT_LIMIT = '2'
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockResolvedValue(undefined)
    const deps = { send, debounceMs: 0, defer: () => {} }

    expect((await handleIncomingMessage(incoming(business, handle, 'uno'), deps)).status).toBe('replied')
    expect((await handleIncomingMessage(incoming(business, handle, 'dos'), deps)).status).toBe('replied')
    complete.mockClear()
    send.mockClear()

    expect((await handleIncomingMessage(incoming(business, handle, 'tres'), deps)).status).toBe('limited')
    expect(send).toHaveBeenCalledWith(RATE_LIMIT_REPLY)
    expect((await handleIncomingMessage(incoming(business, handle, 'cuatro'), deps)).status).toBe('limited')
    expect(send).toHaveBeenCalledTimes(1)
    expect(complete).not.toHaveBeenCalled()
  })

  it('guarda el ID del mensaje enviado para enlazar los estados de entrega', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const wamid = `wamid.${randomUUID()}`
    const send = vi.fn().mockResolvedValue(wamid)
    await handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })
    const stored = await prisma.message.findUnique({ where: { externalId: wamid } })
    expect(stored?.sender).toBe('agent')
    expect(stored?.text).toBe('respuesta de la IA')
  })

  it('si llega otro mensaje mientras la IA piensa, la respuesta vieja se descarta', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockResolvedValue(undefined)
    complete.mockImplementationOnce(async () => {
      const c = await store.findConversationByContact(business.id, 'whatsapp', handle)
      await store.appendIncomingMessage(c!.id, 'una cosa más', randomUUID())
      return { text: 'respuesta vieja', toolCalls: [] }
    })
    const result = await handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })
    expect(result.status).toBe('superseded')
    expect(send).not.toHaveBeenCalled()
  })

  it('si una persona toma la conversación mientras la IA piensa, el agente no escribe encima', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockResolvedValue(undefined)
    complete.mockImplementationOnce(async () => {
      const c = await store.findConversationByContact(business.id, 'whatsapp', handle)
      await store.setAgentPaused(c!.id, true, 'La tomó el equipo')
      return { text: 'respuesta tarde', toolCalls: [] }
    })
    const result = await handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })
    expect(result.status).toBe('paused')
    expect(send).not.toHaveBeenCalled()
  })

  it('si el envío falla, la respuesta ya generada queda en cola y el cron la reenvía', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockRejectedValue(new Error('Meta caído'))
    await expect(handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })).rejects.toThrow('Meta caído')

    const conversation = (await store.findConversationByContact(business.id, 'whatsapp', handle))!
    expect(conversation.messages.some((m) => m.sender === 'agent')).toBe(false) // no figura como contestado
    expect((await listPending('reply')).some((p) => p.conversationId === conversation.id)).toBe(true)

    const resend = vi.spyOn(whatsapp, 'sendWhatsAppMessageWithId').mockImplementation(async () => `wamid.REENVIO.${randomUUID()}`)
    // el reintento espera un minuto: se corre el reloj
    const out = await retryPendingReplies(new Date(Date.now() + 2 * 60_000))
    expect(out.sent).toBeGreaterThanOrEqual(1)
    expect(resend).toHaveBeenCalledWith(handle, 'respuesta de la IA', expect.anything())
    const after = (await store.getConversation(conversation.id))!
    expect(after.messages.filter((m) => m.sender === 'agent').map((m) => m.text)).toEqual(['respuesta de la IA'])
    expect((await listPending('reply')).some((p) => p.conversationId === conversation.id)).toBe(false)
  })

  it('si la IA cae, el cliente recibe el aviso de demora y el cron reintenta la respuesta', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockResolvedValue(undefined)
    complete.mockRejectedValueOnce(new Error('Anthropic caído'))

    const result = await handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })
    expect(result.status).toBe('degraded')
    expect(send).toHaveBeenCalledWith(AI_DOWN_REPLY)
    const conversation = (await store.findConversationByContact(business.id, 'whatsapp', handle))!
    expect((await listPending('ai')).some((p) => p.conversationId === conversation.id)).toBe(true)

    const resend = vi.spyOn(whatsapp, 'sendWhatsAppMessageWithId').mockImplementation(async () => `wamid.IA.${randomUUID()}`)
    const out = await retryDegradedAi()
    expect(out.replied).toBeGreaterThanOrEqual(1)
    expect(resend).toHaveBeenCalledWith(handle, 'respuesta de la IA', expect.anything())
    expect((await listPending('ai')).some((p) => p.conversationId === conversation.id)).toBe(false)
  })

  it('una derivación sin atender recibe un aviso al cliente pasado el plazo, una sola vez', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockResolvedValue(undefined)
    await handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })
    const conversation = (await store.findConversationByContact(business.id, 'whatsapp', handle))!
    await store.setAgentPaused(conversation.id, true, 'Quiere hablar con una persona')
    await store.appendIncomingMessage(conversation.id, '¿alguien me responde?', randomUUID())
    expect(await countUnattendedHandoffs(business.id)).toBe(1)

    // el mensaje del cliente tiene 30 minutos de antigüedad
    await prisma.conversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date(Date.now() - 30 * 60_000), agentPausedAt: new Date(Date.now() - 30 * 60_000) } })
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessageWithId').mockImplementation(async () => `wamid.SLA.${randomUUID()}`)
    vi.spyOn(notifications, 'emailOwners').mockResolvedValue()

    expect((await runHandoffSla()).notified).toBeGreaterThanOrEqual(1)
    expect(sent).toHaveBeenCalledWith(handle, HANDOFF_SLA_REPLY, expect.anything())
    sent.mockClear()
    expect((await runHandoffSla()).notified).toBe(0)
    expect(sent).not.toHaveBeenCalled()
  })

  it('una conversación pausada sin actividad vuelve a atenderla el agente', async () => {
    const business = await newBusiness()
    const handle = randomUUID()
    const send = vi.fn().mockResolvedValue(undefined)
    await handleIncomingMessage(incoming(business, handle, 'hola'), { send, debounceMs: 0, defer: () => {} })
    const conversation = (await store.findConversationByContact(business.id, 'whatsapp', handle))!
    await store.setAgentPaused(conversation.id, true, 'x')

    // con actividad reciente no se toca
    await resumeStalePauses()
    expect((await store.getConversation(conversation.id))!.agentPaused).toBe(true)

    process.env.AGENT_AUTO_RESUME_HOURS = '12'
    const old = new Date(Date.now() - 13 * 3600_000)
    await prisma.conversation.update({ where: { id: conversation.id }, data: { updatedAt: old } })
    // conversación vieja, pero recién tomada: no se le quita a la persona
    await resumeStalePauses()
    expect((await store.getConversation(conversation.id))!.agentPaused).toBe(true)

    await prisma.conversation.update({ where: { id: conversation.id }, data: { agentPausedAt: old } })
    expect(await resumeStalePauses()).toBeGreaterThanOrEqual(1)
    expect((await store.getConversation(conversation.id))!.agentPaused).toBe(false)
  })
})

describe('lecturas acotadas', () => {
  it('trae solo los últimos mensajes y en orden', async () => {
    const business = await newBusiness()
    const conversation = await store.createConversation({ businessId: business.id, channel: 'simulador', contactName: 'X', contactHandle: randomUUID() })
    const base = Date.now() - 100_000
    await prisma.message.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({ conversationId: conversation.id, sender: i % 2 ? 'agent' : 'contact', text: `m${i}`, timestamp: new Date(base + i * 1000) })),
    })
    const recent = (await store.getConversation(conversation.id, 4))!
    expect(recent.messages.map((m) => m.text)).toEqual(['m6', 'm7', 'm8', 'm9'])
    expect((await store.getConversation(conversation.id))!.messages).toHaveLength(10)
  })
})
