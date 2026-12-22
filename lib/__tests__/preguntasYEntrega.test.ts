import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'crypto'
import * as auth from '../auth'
import type { SessionUser } from '../auth'
import { runAgentTool } from '../agentTools'
import { prisma } from '../db'
import { HUMAN_TOOK_REASON } from '../handoffReasons'
import * as notifications from '../notifications'
import { normalizePhone } from '../phone'
import { countUnattendedHandoffs, runHandoffSla } from '../pipelineRecovery'
import * as store from '../store'
import type { Business } from '../types'
import { countPendingQuestions, isSameQuestion, listPendingQuestions, recordUnanswered } from '../unanswered'
import * as whatsapp from '../whatsapp'
import * as businessRoute from '@/app/api/businesses/[id]/route'
import * as preguntasRoute from '@/app/api/businesses/[id]/preguntas/route'

const newBusiness = () =>
  store.createBusiness(
    { agentName: 'A', businessName: 'Negocio', industry: 'i', description: 'd', goals: 'g', tone: 'cercano', channels: ['whatsapp'], configuredAt: '' },
    'manicura',
  )
const chat = (business: Business) =>
  store.createConversation({ businessId: business.id, channel: 'whatsapp', contactName: 'Ana', contactHandle: randomUUID() })
const actAs = (business: Business) =>
  vi.spyOn(auth, 'getCurrentUser').mockResolvedValue({
    id: randomUUID(), email: 'x@example.com', role: 'USER', businesses: [{ businessId: business.id, role: 'OWNER' }],
  } as unknown as SessionUser)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const req = (method: string, body: unknown) =>
  new Request('http://localhost/api', { method, body: JSON.stringify(body) }) as never

afterEach(() => vi.restoreAllMocks())

describe('lo que no supe responder', () => {
  it('reconoce preguntas casi iguales, no las distintas', () => {
    expect(isSameQuestion('¿Tienen estacionamiento?', 'hola, tienen Estacionamiento')).toBe(true)
    expect(isSameQuestion('¿Hacen despacho a Maipú?', 'hacen despacho a maipu')).toBe(true)
    expect(isSameQuestion('¿Hacen despacho a Maipú?', '¿Hacen despacho a Ñuñoa?')).toBe(false)
  })

  it('el agente anota la pregunta, y las repetidas suman', async () => {
    const business = await newBusiness()
    const conversation = await chat(business)
    await runAgentTool({ business, conversation }, 'anotar_pregunta_sin_respuesta', { pregunta: '¿Tienen estacionamiento?', contexto: 'Viene en auto' })
    await runAgentTool({ business, conversation }, 'anotar_pregunta_sin_respuesta', { pregunta: 'tienen estacionamiento' })
    const list = await listPendingQuestions(business.id)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ question: '¿Tienen estacionamiento?', context: 'Viene en auto', timesAsked: 2, conversationId: conversation.id })
  })

  it('derivar anota solo si faltaba un dato', async () => {
    const business = await newBusiness()
    const conversation = await chat(business)
    vi.spyOn(notifications, 'notifyHandoff').mockResolvedValue()
    await runAgentTool({ business, conversation }, 'derivar_a_humano', { motivo: 'Reclamo' })
    expect(await countPendingQuestions(business.id)).toBe(0)
    await runAgentTool({ business, conversation }, 'derivar_a_humano', { motivo: 'Falta dato', pregunta_sin_respuesta: '¿Atienden domingos?' })
    expect(await countPendingQuestions(business.id)).toBe(1)
  })

  it('en el simulador no anota nada', async () => {
    const business = await newBusiness()
    const conversation = await chat(business)
    await runAgentTool({ business, conversation, simulation: true }, 'anotar_pregunta_sin_respuesta', { pregunta: '¿Tienen wifi?' })
    await runAgentTool({ business, conversation, simulation: true }, 'derivar_a_humano', { motivo: 'x', pregunta_sin_respuesta: '¿Tienen wifi?' })
    expect(await countPendingQuestions(business.id)).toBe(0)
  })

  it('responder la pasa al conocimiento una sola vez; descartar no, y no vuelve a aparecer', async () => {
    const business = await newBusiness()
    actAs(business)
    await recordUnanswered({ businessId: business.id, conversationId: null, question: '¿Tienen wifi?' })
    await recordUnanswered({ businessId: business.id, conversationId: null, question: '¿Aceptan mascotas?' })
    const find = async (text: string) => (await listPendingQuestions(business.id)).find((q) => q.question.includes(text))!

    const wifi = await find('wifi')
    const answer = { action: 'responder', id: wifi.id, question: wifi.question, answer: 'Sí, gratis.' }
    expect((await preguntasRoute.PATCH(req('PATCH', { ...answer, answer: ' ' }), ctx(business.id))).status).toBe(400)
    expect((await preguntasRoute.PATCH(req('PATCH', answer), ctx(business.id))).status).toBe(200)
    expect((await preguntasRoute.PATCH(req('PATCH', answer), ctx(business.id))).status).toBe(404)
    expect((await store.listKnowledge(business.id)).map((k) => [k.title, k.content])).toEqual([['¿Tienen wifi?', 'Sí, gratis.']])

    const pets = await find('mascotas')
    expect((await preguntasRoute.PATCH(req('PATCH', { action: 'descartar', id: pets.id }), ctx(business.id))).status).toBe(200)
    expect(await recordUnanswered({ businessId: business.id, conversationId: null, question: 'aceptan mascotas' })).toBe('ignorada')
    expect(await countPendingQuestions(business.id)).toBe(0)
    expect(await store.listKnowledge(business.id)).toHaveLength(1)
  })

  it('un negocio no ve ni toca las preguntas de otro', async () => {
    const [mine, other] = [await newBusiness(), await newBusiness()]
    await recordUnanswered({ businessId: other.id, conversationId: null, question: '¿Tienen wifi?' })
    const [question] = await listPendingQuestions(other.id)
    actAs(mine)
    const body = { action: 'responder', id: question.id, question: question.question, answer: 'hack' }
    expect((await preguntasRoute.GET(req('POST', {}), ctx(other.id))).status).toBe(404)
    expect((await preguntasRoute.PATCH(req('PATCH', body), ctx(other.id))).status).toBe(404)
    expect((await preguntasRoute.PATCH(req('PATCH', body), ctx(mine.id))).status).toBe(404)
    expect(await countPendingQuestions(other.id)).toBe(1)
  })
})

describe('celular de avisos del dueño', () => {
  it('normaliza a dígitos con país', () => {
    expect(normalizePhone('+56 9 1234 5678')).toBe('56912345678')
    expect(normalizePhone('9 1234 5678')).toBe('56912345678')
    expect(normalizePhone('+54 9 11 5555-0000')).toBe('5491155550000')
    expect(normalizePhone('12345')).toBeNull()
    expect(normalizePhone('mi celular 912345678')).toBeNull()
  })

  it('se guarda desde Configurar, valida, y no se borra si no viene', async () => {
    const business = await newBusiness()
    actAs(business)
    const { configuredAt: _c, ...config } = business.config
    const put = (extra: object) => businessRoute.PUT(req('PUT', { ...config, ...extra }), ctx(business.id))
    expect((await put({ alertPhone: '9 1234 5678' })).status).toBe(200)
    expect((await put({ alertPhone: 'abc' })).status).toBe(400)
    expect((await put({})).status).toBe(200)
    expect((await store.getBusiness(business.id))!.alertPhone).toBe('56912345678')
    expect((await put({ alertPhone: '' })).status).toBe(200)
    expect((await store.getBusiness(business.id))!.alertPhone).toBe('')
  })

  it('al derivar le llega el aviso aunque ya haya vendedor asignado', async () => {
    const business = await store.setAlertPhone((await newBusiness()).id, '56912345678')
    const conversation = await chat(business)
    // el dueño le escribió hace poco al número del negocio: va mensaje normal
    await store.createConversation({ businessId: business.id, channel: 'whatsapp', contactName: 'Dueño', contactHandle: '56912345678' })
    const seller = await prisma.seller.create({ data: { businessId: business.id, name: 'Caro', phone: '56999999999' } })
    await prisma.conversation.update({ where: { id: conversation.id }, data: { sellerId: seller.id } })
    const send = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    await notifications.alertTeamByWhatsApp(business, conversation, 'Reclamo')
    expect(send.mock.calls.map((c) => c[0])).toEqual(['56912345678'])

    // si el dueño es ese vendedor, no se le avisa dos veces
    send.mockClear()
    await prisma.seller.update({ where: { id: seller.id }, data: { phone: '56912345678' } })
    await notifications.alertTeamByWhatsApp(business, conversation, 'Reclamo')
    expect(send).not.toHaveBeenCalled()
  })
})

describe('estado de entrega', () => {
  it('avanza sin retroceder y solo en mensajes propios del negocio', async () => {
    const [business, other] = [await newBusiness(), await newBusiness()]
    const conversation = await chat(business)
    const wamid = `wamid.${randomUUID()}`
    await store.appendMessage(conversation.id, { sender: 'agent', text: 'hola', externalId: wamid })
    const status = async () => (await store.getConversation(conversation.id))!.messages[0].deliveryStatus

    await store.setDeliveryStatus(other.id, wamid, 'failed')
    expect(await status()).toBeUndefined()
    await store.setDeliveryStatus(business.id, wamid, 'sent')
    await store.setDeliveryStatus(business.id, wamid, 'read')
    await store.setDeliveryStatus(business.id, wamid, 'delivered')
    await store.setDeliveryStatus(business.id, wamid, 'failed')
    expect(await status()).toBe('read')

    const failed = `wamid.${randomUUID()}`
    await store.appendMessage(conversation.id, { sender: 'agent', text: 'chao', externalId: failed })
    await store.setDeliveryStatus(business.id, failed, 'sent')
    await store.setDeliveryStatus(business.id, failed, 'failed')
    expect((await store.getConversation(conversation.id))!.messages[1].deliveryStatus).toBe('failed')
    expect(store.isDeliveryStatus('toString')).toBe(false)
  })
})

describe('plazo de atención desde que se derivó', () => {
  it('avisa aunque lo último sea la despedida del agente, una sola vez, y no si ya contestó una persona', async () => {
    const business = await newBusiness()
    const conversation = await chat(business)
    await store.setAgentPaused(conversation.id, true, 'Quiere hablar con una persona')
    const pausedAt = (await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).agentPausedAt
    await store.setAgentPaused(conversation.id, true, 'Quiere hablar con una persona')
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).agentPausedAt).toEqual(pausedAt)

    await store.appendMessage(conversation.id, { sender: 'agent', text: 'Una persona te va a responder por acá.' })
    expect(await countUnattendedHandoffs(business.id)).toBe(1)
    await prisma.conversation.update({ where: { id: conversation.id }, data: { agentPausedAt: new Date(Date.now() - 20 * 60_000) } })

    const sent = vi.spyOn(whatsapp, 'sendWhatsAppMessageWithId').mockImplementation(async () => `wamid.${randomUUID()}`)
    vi.spyOn(notifications, 'emailOwners').mockResolvedValue()
    await runHandoffSla()
    await runHandoffSla()
    expect(sent.mock.calls.filter((c) => c[0] === conversation.contactHandle)).toHaveLength(1)

    await store.appendMessage(conversation.id, { sender: 'human', text: 'Hola, soy Caro' })
    expect(await countUnattendedHandoffs(business.id)).toBe(0)
    await store.setAgentPaused(conversation.id, false)
    expect((await prisma.conversation.findUniqueOrThrow({ where: { id: conversation.id } })).agentPausedAt).toBeNull()
  })

  it('tomarla a mano no cuenta como sin atender', async () => {
    const business = await newBusiness()
    const conversation = await chat(business)
    await store.appendMessage(conversation.id, { sender: 'agent', text: 'hola' })
    await store.setAgentPaused(conversation.id, true, HUMAN_TOOK_REASON)
    expect(await countUnattendedHandoffs(business.id)).toBe(0)
  })
})
