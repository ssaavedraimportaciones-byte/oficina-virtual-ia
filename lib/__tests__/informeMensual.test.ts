import { beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import * as store from '../store'
import { buildMonthlyReport, isAfterHours, monthLabel, monthRange, monthlyReportEmail, previousMonthRange, runMonthlyReports } from '../informeMensual'

vi.mock('../email', async (orig) => ({ ...(await orig<typeof import('../email')>()), sendEmail: vi.fn(async () => ({ sent: true })) }))

describe('informe mensual', () => {
  let businessId: string
  // 10 de noviembre de 2026, 15:00 en Santiago (UTC-3): un martes.
  const inNovember = new Date('2026-11-10T18:00:00Z')

  beforeAll(async () => {
    const b = await store.createBusiness(
      { agentName: 'Bella', businessName: 'Informe SpA', industry: 'Manicura', description: 'x', goals: 'y', tone: 'cercano', channels: ['whatsapp'], configuredAt: new Date().toISOString() },
      'manicura',
    )
    businessId = b.id
    const user = await prisma.user.create({ data: { email: `informe-${Date.now()}@test.cl`, passwordHash: 'x' } })
    await prisma.businessMember.create({ data: { businessId, userId: user.id, role: 'OWNER' } })
    const conv = await prisma.conversation.create({ data: { businessId, channel: 'whatsapp', contactName: 'Ana', contactHandle: '569', createdAt: inNovember, handoffReason: 'reclamo' } })
    await prisma.message.createMany({
      data: [
        { conversationId: conv.id, sender: 'contact', text: 'hola', timestamp: inNovember },
        { conversationId: conv.id, sender: 'agent', text: 'hola!', timestamp: inNovember },
        // Sábado 14 de noviembre a las 23:30 de Santiago: fuera de horario.
        { conversationId: conv.id, sender: 'agent', text: 'listo', timestamp: new Date('2026-11-15T02:30:00Z') },
      ],
    })
    await prisma.order.create({ data: { businessId, contactName: 'Ana', contactHandle: '569', total: 9000, createdAt: inNovember } })
    await prisma.order.create({ data: { businessId, contactName: 'Ana', contactHandle: '569', total: 5000, status: 'cancelado', createdAt: inNovember } })
  })

  it('arma el mes en la zona del negocio', () => {
    const r = monthRange(inNovember)
    expect(r.month).toBe('2026-11')
    expect(r.start.toISOString()).toBe('2026-11-01T03:00:00.000Z')
    expect(previousMonthRange(new Date('2026-12-02T12:00:00Z')).month).toBe('2026-11')
    expect(monthLabel('2026-11')).toBe('noviembre 2026')
  })

  it('cuenta fuera de horario: noches y fines de semana', () => {
    expect(isAfterHours(inNovember)).toBe(false)
    expect(isAfterHours(new Date('2026-11-15T02:30:00Z'))).toBe(true)
  })

  it('resume conversaciones, respuestas, pedidos válidos y horas ahorradas', async () => {
    const r = await buildMonthlyReport(businessId, monthRange(inNovember))
    expect(r.conversations).toBe(1)
    expect(r.agentReplies).toBe(2)
    expect(r.afterHoursReplies).toBe(1)
    expect(r.orders).toBe(1)
    expect(r.salesTotal).toBe(9000)
    expect(r.handoffs).toBe(1)
    expect(r.hoursSaved).toBe(0.1)
    const mail = monthlyReportEmail('Informe SpA', r, 'https://x/panel')
    expect(mail.subject).toContain('noviembre 2026')
    expect(mail.text).toContain('Pedidos: 1 · $9.000')
  })

  it('se envía una sola vez por mes y solo los primeros días', async () => {
    expect((await runMonthlyReports(new Date("2026-12-10T15:00:00Z"), 100_000)).sent).toBe(0)
    const first = await runMonthlyReports(new Date("2026-12-02T15:00:00Z"), 100_000)
    expect(first.sent).toBeGreaterThanOrEqual(1)
    const b = await prisma.business.findUnique({ where: { id: businessId } })
    expect(b?.monthlyReportSentFor).toBe('2026-11')
    const again = await runMonthlyReports(new Date("2026-12-03T15:00:00Z"), 100_000)
    const b2 = await prisma.business.findUnique({ where: { id: businessId } })
    expect(b2?.monthlyReportSentFor).toBe('2026-11')
    expect(again.sent).toBe(0)
  })
})
