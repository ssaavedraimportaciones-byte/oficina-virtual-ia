import { appUrl } from './auth'
import { prisma } from './db'
import { emailOwners } from './notifications'
import { businessNow, startOfBusinessMonth } from './timezone'

/**
 * Informe mensual para el dueño: qué hizo el agente el mes pasado, en números
 * que se entienden sin abrir el panel (conversaciones atendidas, horas y mesas
 * reservadas, pedidos y ventas, lo que respondió fuera de horario y cuántas
 * horas de trabajo le ahorró). Lo pidieron los dueños en la encuesta: quieren
 * ver el ahorro en números. Sale por correo una vez al mes (cron) y se ve
 * también en el Resumen del panel.
 */

/** Minutos que una persona tarda en promedio en leer y contestar un mensaje. */
export const MINUTES_PER_REPLY = 2

export interface MonthlyReport {
  /** "2026-11" */
  month: string
  label: string
  conversations: number
  agentReplies: number
  afterHoursReplies: number
  appointments: number
  reservations: number
  orders: number
  salesTotal: number
  handoffs: number
  won: number
  hoursSaved: number
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** Inicio y fin (instantes UTC) del mes del negocio que contiene `at`. */
export function monthRange(at: Date): { start: Date; end: Date; month: string } {
  const start = startOfBusinessMonth(at)
  const end = startOfBusinessMonth(new Date(start.getTime() + 40 * 86_400_000))
  return { start, end, month: businessNow(new Date(start.getTime() + 3_600_000)).date.slice(0, 7) }
}

/** El mes anterior al de `at`. */
export function previousMonthRange(at: Date = new Date()) {
  const current = startOfBusinessMonth(at)
  return monthRange(new Date(current.getTime() - 86_400_000))
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

/** Fuera de horario: antes de las 9:00, desde las 20:00, o fin de semana (hora del negocio). */
export function isAfterHours(at: Date): boolean {
  const { date, time } = businessNow(at)
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
  return dow === 0 || dow === 6 || time < '09:00' || time >= '20:00'
}

export async function buildMonthlyReport(businessId: string, range: { start: Date; end: Date; month: string }): Promise<MonthlyReport> {
  const created = { gte: range.start, lt: range.end }
  const [conversations, replies, appointments, reservations, orders, handoffs, won] = await Promise.all([
    prisma.conversation.count({ where: { businessId, createdAt: created } }),
    prisma.message.findMany({ where: { sender: 'agent', timestamp: created, conversation: { businessId } }, select: { timestamp: true } }),
    prisma.appointment.count({ where: { businessId, createdAt: created, status: { not: 'cancelado' } } }),
    prisma.tableReservation.count({ where: { businessId, createdAt: created } }),
    prisma.order.findMany({ where: { businessId, createdAt: created, status: { not: 'cancelado' } }, select: { total: true, paymentStatus: true } }),
    prisma.conversation.count({ where: { businessId, createdAt: created, handoffReason: { not: '' } } }),
    prisma.conversation.count({ where: { businessId, stage: 'ganado', stageChangedAt: created } }),
  ])
  const valid = orders.filter((o) => o.paymentStatus !== 'vencido')
  return {
    month: range.month,
    label: monthLabel(range.month),
    conversations,
    agentReplies: replies.length,
    afterHoursReplies: replies.filter((r) => isAfterHours(r.timestamp)).length,
    appointments,
    reservations,
    orders: valid.length,
    salesTotal: valid.reduce((sum, o) => sum + o.total, 0),
    handoffs,
    won,
    hoursSaved: Math.round(((replies.length * MINUTES_PER_REPLY) / 60) * 10) / 10,
  }
}

const clp = (n: number) => `$${n.toLocaleString('es-CL')}`

export function monthlyReportEmail(businessName: string, r: MonthlyReport, panelUrl: string) {
  const rows: [string, string][] = [
    ['Conversaciones atendidas', String(r.conversations)],
    ['Respuestas del agente', String(r.agentReplies)],
    ['…de esas, fuera de horario', String(r.afterHoursReplies)],
    ...(r.appointments ? ([['Horas agendadas', String(r.appointments)]] as [string, string][]) : []),
    ...(r.reservations ? ([['Mesas reservadas', String(r.reservations)]] as [string, string][]) : []),
    ...(r.orders ? ([['Pedidos', `${r.orders} · ${clp(r.salesTotal)}`]] as [string, string][]) : []),
    ['Derivadas a tu equipo', String(r.handoffs)],
    ['Tiempo que no pasaste contestando', `${r.hoursSaved.toLocaleString('es-CL')} h`],
  ]
  const subject = `Tu agente en ${r.label}: ${r.conversations} conversaciones, ${r.hoursSaved.toLocaleString('es-CL')} h ahorradas`
  const text = [`Así le fue a tu agente de ${businessName} en ${r.label}:`, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', `Detalle en tu panel: ${panelUrl}`].join('\n')
  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px">
<p>Así le fue a tu agente de <b>${escapeHtml(businessName)}</b> en <b>${r.label}</b>:</p>
<table style="border-collapse:collapse;width:100%">${rows
    .map(([k, v]) => `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${k}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right"><b>${v}</b></td></tr>`)
    .join('')}</table>
<p style="color:#666;font-size:13px">El tiempo ahorrado se calcula con ${MINUTES_PER_REPLY} minutos por respuesta, lo que tarda una persona en leer y contestar.</p>
<p><a href="${panelUrl}">Ver el detalle en tu panel</a></p></div>`
  return { subject, html, text }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/**
 * Lo llama el cron. Manda el informe del mes pasado a los dueños de cada
 * negocio, una sola vez por mes (Business.monthlyReportSentFor). Solo los
 * primeros días del mes, y solo a negocios con actividad ese mes.
 */
export async function runMonthlyReports(now: Date = new Date(), limit = 20): Promise<{ sent: number }> {
  const day = Number(businessNow(now).date.slice(8, 10))
  if (day > 5) return { sent: 0 }
  const range = previousMonthRange(now)
  const pending = await prisma.business.findMany({
    where: { OR: [{ monthlyReportSentFor: null }, { monthlyReportSentFor: { lt: range.month } }] },
    select: { id: true, businessName: true },
    take: limit,
  })
  let sent = 0
  for (const b of pending) {
    // Se marca antes de enviar: si dos crones se pisan, nadie recibe dos correos.
    const claimed = await prisma.business.updateMany({
      where: { id: b.id, OR: [{ monthlyReportSentFor: null }, { monthlyReportSentFor: { lt: range.month } }] },
      data: { monthlyReportSentFor: range.month },
    })
    if (claimed.count === 0) continue
    const report = await buildMonthlyReport(b.id, range)
    if (report.conversations === 0 && report.agentReplies === 0) continue
    await emailOwners(b.id, monthlyReportEmail(b.businessName, report, `${appUrl()}/panel/${b.id}/resumen`))
    sent += 1
  }
  return { sent }
}
