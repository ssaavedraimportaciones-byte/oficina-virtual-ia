import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import { parseKhipuNotification, verifyKhipuSignature } from '../khipu'
import * as khipu from '../khipu'
import { getSalesSettings, requestPayment, saveSalesSettings } from '../payments'
import { createBusiness, createOrder, addProduct, listProducts } from '../store'
import { POST as khipuWebhook } from '../../app/api/webhooks/khipu/route'
import { NextRequest } from 'next/server'

const config = {
  agentName: 'Rodri', businessName: 'Pancho Rodante', industry: 'Food truck', description: 'x', goals: 'vender',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

const SECRET = '1a4cbbbeb8bdb7e1d73572b9cc43ce4ce18f79d9'

function signed(body: string, secret = SECRET, at = Date.now()): string {
  const s = createHmac('sha256', secret).update(`${at}.${body}`).digest('base64')
  return `t=${at},s=${s}`
}

async function negocioConKhipu() {
  const business = await createBusiness(config, 'otro')
  vi.spyOn(khipu, 'checkKhipuKey').mockResolvedValue(true)
  const saved = await saveSalesSettings(business.id, {
    paymentsEnabled: true,
    khipuApiKey: 'clave-de-prueba-123456',
    khipuSecret: SECRET,
  })
  expect(saved.ok).toBe(true)
  return business
}

async function pedido(businessId: string, total = 9990) {
  await addProduct({ businessId, name: 'Completo', price: total, stock: null })
  const products = await listProducts(businessId)
  const result = await createOrder({
    businessId,
    conversationId: null,
    contactName: 'Ana',
    contactHandle: '56911112222',
    requested: [{ producto: products[0].name, cantidad: 1 }],
    note: '',
  })
  if (!result.ok) throw new Error('no se pudo crear el pedido de prueba')
  return result.order
}

function aviso(body: string, signature: string | null): NextRequest {
  return new NextRequest('https://zerovistochile.com/api/webhooks/khipu', {
    method: 'POST',
    body,
    headers: signature ? { 'x-khipu-signature': signature } : {},
  })
}

afterEach(() => vi.restoreAllMocks())

describe('firma del aviso de Khipu', () => {
  // Ejemplo de la documentación de Khipu: si esto pasa, la firma se calcula igual que allá.
  const ejemplo =
    '{"payment_id":"zfxnocsow6mz","receiver_id":990939,"subject":"TEST_COBRO","amount":"1000.0000"}'

  it('acepta una firma correcta', () => {
    expect(verifyKhipuSignature(ejemplo, signed(ejemplo), SECRET)).toBe(true)
  })

  it('rechaza cuerpo cambiado, secreto equivocado y cabecera rara', () => {
    const header = signed(ejemplo)
    expect(verifyKhipuSignature(ejemplo + ' ', header, SECRET)).toBe(false)
    expect(verifyKhipuSignature(ejemplo, header, 'otro-secreto')).toBe(false)
    expect(verifyKhipuSignature(ejemplo, 's=solo-firma', SECRET)).toBe(false)
    expect(verifyKhipuSignature(ejemplo, null, SECRET)).toBe(false)
    expect(verifyKhipuSignature(ejemplo, header, '')).toBe(false)
  })

  it('rechaza un aviso viejo guardado para reenviarlo', () => {
    const viejo = Date.now() - 60 * 60 * 1000
    expect(verifyKhipuSignature(ejemplo, signed(ejemplo, SECRET, viejo), SECRET)).toBe(false)
  })

  it('lee el pedido y el monto del aviso', () => {
    expect(parseKhipuNotification('{"payment_id":"abc","transaction_id":"ped-1","amount":1000,"currency":"CLP"}')).toEqual({
      paymentId: 'abc', transactionId: 'ped-1', amount: 1000, currency: 'CLP',
    })
    expect(parseKhipuNotification('no es json')).toBeNull()
    expect(parseKhipuNotification('{"payment_id":"abc"}')).toBeNull()
  })
})

describe('cobro con Khipu', () => {
  it('el agente entrega el link de transferencia que se confirma solo', async () => {
    const business = await negocioConKhipu()
    expect((await getSalesSettings(business.id)).khipuConnected).toBe(true)
    vi.spyOn(khipu, 'createKhipuPayment').mockResolvedValue({
      paymentId: 'pay-1',
      paymentUrl: 'https://khipu.com/payment/info/pay-1',
      simplifiedUrl: 'https://app.khipu.com/payment/simplified/pay-1',
    })
    const order = await pedido(business.id)
    const texto = await requestPayment(order, 'Pancho Rodante')
    expect(texto).toContain('https://app.khipu.com/payment/simplified/pay-1')
    expect(texto).toContain('sin mandar comprobante')
    const row = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(row.paymentStatus).toBe('esperando')
    expect(row.paymentLink).toContain('simplified/pay-1')
  })
})

describe('aviso de pago de Khipu', () => {
  it('marca pagado solo si la firma calza y Khipu confirma el pago', async () => {
    const business = await negocioConKhipu()
    vi.spyOn(khipu, 'createKhipuPayment').mockResolvedValue({
      paymentId: 'pay-2', paymentUrl: 'https://khipu.com/p/2', simplifiedUrl: null,
    })
    const order = await pedido(business.id)
    await requestPayment(order, 'Pancho Rodante')
    const body = JSON.stringify({ payment_id: 'pay-2', transaction_id: order.id, amount: 9990, currency: 'CLP' })
    const consulta = vi.spyOn(khipu, 'getKhipuPayment').mockResolvedValue({
      status: 'done', amount: 9990, transactionId: order.id,
    })

    // Sin firma: no pasa nada, pero se responde 200 para que Khipu no reintente eternamente.
    expect((await khipuWebhook(aviso(body, null))).status).toBe(200)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('esperando')
    expect(consulta).not.toHaveBeenCalled()

    // Con firma correcta sí se confirma.
    expect((await khipuWebhook(aviso(body, signed(body)))).status).toBe(200)
    const pagado = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(pagado.paymentStatus).toBe('pagado')
    expect(pagado.paymentMethod).toBe('khipu')
  })

  it('no confirma si Khipu dice que el pago no está listo o el monto no alcanza', async () => {
    const business = await negocioConKhipu()
    vi.spyOn(khipu, 'createKhipuPayment').mockResolvedValue({
      paymentId: 'pay-3', paymentUrl: 'https://khipu.com/p/3', simplifiedUrl: null,
    })
    const order = await pedido(business.id)
    await requestPayment(order, 'Pancho Rodante')
    const body = JSON.stringify({ payment_id: 'pay-3', transaction_id: order.id, amount: 9990, currency: 'CLP' })

    vi.spyOn(khipu, 'getKhipuPayment').mockResolvedValue({ status: 'verifying', amount: 9990, transactionId: order.id })
    await khipuWebhook(aviso(body, signed(body)))
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('esperando')

    vi.spyOn(khipu, 'getKhipuPayment').mockResolvedValue({ status: 'done', amount: 500, transactionId: order.id })
    await khipuWebhook(aviso(body, signed(body)))
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('esperando')
  })

  it('un aviso de otro negocio no toca este pedido', async () => {
    const a = await negocioConKhipu()
    vi.spyOn(khipu, 'createKhipuPayment').mockResolvedValue({
      paymentId: 'pay-4', paymentUrl: 'https://khipu.com/p/4', simplifiedUrl: null,
    })
    const order = await pedido(a.id)
    await requestPayment(order, 'Pancho Rodante')
    const body = JSON.stringify({ payment_id: 'pay-4', transaction_id: order.id, amount: 9990, currency: 'CLP' })
    // Firmado con el secreto de otro comercio.
    vi.spyOn(khipu, 'getKhipuPayment').mockResolvedValue({ status: 'done', amount: 9990, transactionId: order.id })
    await khipuWebhook(aviso(body, signed(body, 'secreto-de-otro-comercio')))
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('esperando')
  })
})
