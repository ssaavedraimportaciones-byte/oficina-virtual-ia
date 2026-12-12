import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'crypto'
import { prisma } from '../db'
import * as mp from '../mpPlatform'
import { activatePlan, parseReference, recordSetupPaid, recordSubscriptionPaid } from '../mpPlatform'
import { POST as mpWebhook } from '../../app/api/webhooks/mp-platform/route'
import { NextRequest } from 'next/server'

async function usuario() {
  return prisma.user.create({
    data: { email: `u${randomUUID().slice(0, 8)}@zv.cl`, passwordHash: 'x', plan: 'FREE' },
  })
}

function aviso(type: string, id: string): NextRequest {
  return new NextRequest('https://zerovistochile.com/api/webhooks/mp-platform', {
    method: 'POST',
    body: JSON.stringify({ type, data: { id } }),
    headers: { 'Content-Type': 'application/json' },
  })
}

beforeEach(() => {
  vi.stubEnv('MP_PLATFORM_ACCESS_TOKEN', 'APP_USR-platform-token')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('referencia externa', () => {
  it('distingue plan de implementación', () => {
    expect(parseReference('plan:u1:NEGOCIOS')).toEqual({ kind: 'plan', userId: 'u1', plan: 'NEGOCIOS' })
    expect(parseReference('setup:u1:b1')).toEqual({ kind: 'setup', userId: 'u1', businessId: 'b1' })
    expect(parseReference(null)).toBeNull()
    expect(parseReference('otra cosa')).toBeNull()
  })
})

describe('activar plan', () => {
  it('solo acepta planes válidos', async () => {
    const u = await usuario()
    await activatePlan(u.id, 'NEGOCIOS')
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).plan).toBe('NEGOCIOS')
    await activatePlan(u.id, 'INVENTADO')
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).plan).toBe('NEGOCIOS')
  })
})

describe('registrar pagos sin duplicar', () => {
  it('el mismo pago no se cuenta dos veces', async () => {
    const u = await usuario()
    const pid = randomUUID().replace(/\D/g, '').slice(0, 10) || '1'
    const detail = { id: pid, status: 'approved', amount: 95000, externalReference: `plan:${u.id}:NEGOCIOS` }
    await recordSubscriptionPaid(detail, u.id)
    await recordSubscriptionPaid(detail, u.id)
    expect(await prisma.payment.count({ where: { userId: u.id } })).toBe(1)
  })

  it('la implementación marca el local pagado', async () => {
    const u = await usuario()
    const b = await prisma.business.create({
      data: {
        templateId: 'otro', agentName: 'A', businessName: 'B', industry: 'x', description: 'x', goals: 'x',
        tone: 'cercano', channels: ['whatsapp'], hours: [],
      },
    })
    await recordSetupPaid({ id: randomUUID().replace(/\D/g, '').slice(0, 10) || '999', status: 'approved', amount: 150000, externalReference: `setup:${u.id}:${b.id}` }, b.id, u.id)
    expect((await prisma.business.findUniqueOrThrow({ where: { id: b.id } })).setupFeePaidAt).not.toBeNull()
  })
})

describe('webhook de cobro de ZeroVisto', () => {
  it('activa el plan solo si Mercado Pago confirma el pago', async () => {
    const u = await usuario()
    const consulta = vi.spyOn(mp, 'getPlatformPayment')

    // Pago no aprobado: no pasa nada.
    const p1 = randomUUID().replace(/\D/g, '').slice(0, 10) || '11'
    consulta.mockResolvedValueOnce({ id: p1, status: 'pending', amount: 95000, externalReference: `plan:${u.id}:NEGOCIOS` })
    expect((await mpWebhook(aviso('payment', p1))).status).toBe(200)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).plan).toBe('FREE')

    // Aprobado: activa y registra.
    const p2 = randomUUID().replace(/\D/g, '').slice(0, 10) || '22'
    consulta.mockResolvedValueOnce({ id: p2, status: 'approved', amount: 95000, externalReference: `plan:${u.id}:NEGOCIOS` })
    expect((await mpWebhook(aviso('payment', p2))).status).toBe(200)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).plan).toBe('NEGOCIOS')
    expect(await prisma.payment.count({ where: { userId: u.id } })).toBe(1)
  })

  it('una suscripción cancelada baja al usuario a FREE', async () => {
    const u = await usuario()
    await prisma.user.update({ where: { id: u.id }, data: { plan: 'NEGOCIOS', mpPreapprovalId: 'pre-1' } })
    vi.spyOn(mp, 'getPreapproval').mockResolvedValue({ status: 'cancelled', externalReference: `plan:${u.id}:NEGOCIOS` })
    await mpWebhook(aviso('subscription_preapproval', 'pre-1'))
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).plan).toBe('FREE')
  })

  it('sin token de plataforma, el webhook no hace nada', async () => {
    vi.unstubAllEnvs()
    const spy = vi.spyOn(mp, 'getPlatformPayment')
    expect((await mpWebhook(aviso('payment', '5'))).status).toBe(200)
    expect(spy).not.toHaveBeenCalled()
  })
})
