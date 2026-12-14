import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import * as store from '../store'
import { isBusinessPaused, pausePlan, PauseError, resumeExpiredPauses } from '../pausaPlan'
import { pauseDaysUsed } from '../pausaReglas'

afterEach(() => vi.unstubAllGlobals())

describe('pausar el plan en temporada baja', () => {
  let userId: string
  let businessId: string

  beforeAll(async () => {
    process.env.MP_PLATFORM_ACCESS_TOKEN = process.env.MP_PLATFORM_ACCESS_TOKEN || 'TEST-token'
    const b = await store.createBusiness(
      { agentName: 'Bella', businessName: 'Pausa SpA', industry: 'Fotografía', description: 'x', goals: 'y', tone: 'cercano', channels: ['whatsapp'], configuredAt: new Date().toISOString() },
      'generico',
    )
    businessId = b.id
    const u = await prisma.user.create({ data: { email: `pausa-${Date.now()}@test.cl`, passwordHash: 'x', plan: 'BASICO', mpPreapprovalId: 'pre_123' } })
    userId = u.id
    await prisma.businessMember.create({ data: { businessId, userId, role: 'OWNER' } })
  })

  it('pausa en Mercado Pago, conserva el plan y deja al agente en pausa', async () => {
    const calls: { url: string; body: string }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: String(init?.body) })
      return new Response('{}', { status: 200 })
    }))
    expect(await isBusinessPaused(businessId)).toBe(false)
    await pausePlan(userId, true)
    expect(calls[0].url).toContain('/preapproval/pre_123')
    expect(JSON.parse(calls[0].body)).toEqual({ status: 'paused' })
    const u = await prisma.user.findUnique({ where: { id: userId } })
    expect(u?.plan).toBe('BASICO')
    expect(u?.planPausedAt).not.toBeNull()
    expect(await isBusinessPaused(businessId)).toBe(true)

    await pausePlan(userId, false)
    expect(JSON.parse(calls[1].body)).toEqual({ status: 'authorized' })
    expect(await isBusinessPaused(businessId)).toBe(false)
  })

  it('si Mercado Pago falla, no marca la pausa', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('error', { status: 500 })))
    await expect(pausePlan(userId, true)).rejects.toThrow()
    expect((await prisma.user.findUnique({ where: { id: userId } }))?.planPausedAt).toBeNull()
  })

  it('no deja pausar sin plan contratado', async () => {
    const free = await prisma.user.create({ data: { email: `free-${Date.now()}@test.cl`, passwordHash: 'x' } })
    await expect(pausePlan(free.id, true)).rejects.toBeInstanceOf(PauseError)
  })
  it('cuenta los días de pausa de los últimos 12 meses', () => {
    const now = new Date('2027-06-01T00:00:00Z')
    const hist = [{ from: '2026-01-01T00:00:00Z', to: '2026-03-01T00:00:00Z' }, { from: '2027-01-01T00:00:00Z', to: '2027-01-31T00:00:00Z' }]
    expect(pauseDaysUsed(hist, null, now)).toBe(30)
    expect(pauseDaysUsed(hist, new Date('2027-05-01T00:00:00Z'), now)).toBe(61)
  })

  it('no deja pasar de 3 meses y el cron la reanuda sola', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => {
      calls.push(String(init?.body))
      return new Response('{}', { status: 200 })
    }))
    const t0 = new Date('2027-02-01T00:00:00Z')
    await prisma.user.update({ where: { id: userId }, data: { planPausedAt: null, planPauseHistory: [] } })
    await pausePlan(userId, true, t0)
    expect(await resumeExpiredPauses(new Date('2027-03-01T00:00:00Z'))).toBe(0)
    expect(await resumeExpiredPauses(new Date('2027-05-03T00:00:00Z'))).toBeGreaterThanOrEqual(1)
    const u = await prisma.user.findUnique({ where: { id: userId } })
    expect(u?.planPausedAt).toBeNull()
    expect(JSON.parse(calls[calls.length - 1])).toEqual({ status: 'authorized' })
    await expect(pausePlan(userId, true, new Date('2027-05-04T00:00:00Z'))).rejects.toThrow(/3 meses/)
  })
})
