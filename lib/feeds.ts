import { prisma } from './db'
import { businessTimezone } from './timezone'

/**
 * Enlaces privados para que el dueño vea su negocio en las herramientas que ya
 * usa, sin instalar nada:
 * - Agenda (.ics): Google Calendar, Outlook o el calendario del iPhone se
 *   suscriben a la URL y muestran las horas y reservas que tomó el agente.
 * - Pedidos y contactos (.csv): Google Sheets los trae con =IMPORTDATA("url")
 *   y se actualizan solos.
 */

/** Escapa texto para iCalendar (RFC 5545). */
export function icsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** "2026-12-12T11:00" + minutos → "20261212T110000" y su fin, en hora local. */
export function icsLocal(startsAt: string, addMinutes = 0): string {
  const d = new Date(`${startsAt.slice(0, 16)}:00Z`)
  d.setUTCMinutes(d.getUTCMinutes() + addMinutes)
  return d.toISOString().slice(0, 19).replace(/[-:]/g, '')
}

/** Corta líneas largas como pide el formato (75 octetos aprox.). */
function fold(line: string): string {
  const out: string[] = []
  let rest = line
  while (rest.length > 74) {
    out.push(rest.slice(0, 74))
    rest = ' ' + rest.slice(74)
  }
  out.push(rest)
  return out.join('\r\n')
}

export interface IcsEvent {
  uid: string
  startsAt: string
  durationMinutes: number
  summary: string
  description: string
}

export function buildIcs(calendarName: string, events: IcsEvent[], stamp: Date = new Date()): string {
  const tz = businessTimezone()
  const dtstamp = stamp.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ZeroVisto//Agenda//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(calendarName)}`,
    `X-WR-TIMEZONE:${tz}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
  ]
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@zerovistochile.com`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;TZID=${tz}:${icsLocal(e.startsAt)}`,
      `DTEND;TZID=${tz}:${icsLocal(e.startsAt, e.durationMinutes)}`,
      `SUMMARY:${icsText(e.summary)}`,
      `DESCRIPTION:${icsText(e.description)}`,
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

export async function agendaIcs(businessId: string): Promise<string> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const [business, appts, reservations] = await Promise.all([
    prisma.business.findUnique({ where: { id: businessId }, select: { businessName: true } }),
    prisma.appointment.findMany({
      where: { businessId, status: 'confirmado', startsAt: { gte: since } },
      orderBy: { startsAt: 'asc' },
      take: 2000,
    }),
    prisma.tableReservation.findMany({
      where: { businessId, status: 'confirmado', startsAt: { gte: since } },
      orderBy: { startsAt: 'asc' },
      take: 2000,
    }),
  ])
  const events: IcsEvent[] = [
    ...appts.map((a) => ({
      uid: `hora-${a.id}`,
      startsAt: a.startsAt,
      durationMinutes: a.durationMinutes,
      summary: `${a.serviceName} — ${a.contactName}`,
      description: [
        `Cliente: ${a.contactName} (${a.contactHandle})`,
        a.professionalName ? `Atiende: ${a.professionalName}` : '',
        'Agendado por el agente de ZeroVisto',
      ]
        .filter(Boolean)
        .join('\n'),
    })),
    ...reservations.map((r) => ({
      uid: `reserva-${r.id}`,
      startsAt: r.startsAt,
      durationMinutes: r.durationMinutes,
      summary: `Reserva ${r.partySize} pers. — ${r.contactName}`,
      description: [`Mesa ${r.tableLabel} (${r.floorName})`, `Cliente: ${r.contactName} (${r.contactHandle})`, r.note]
        .filter(Boolean)
        .join('\n'),
    })),
  ]
  return buildIcs(`${business?.businessName ?? 'Agenda'} · ZeroVisto`, events)
}

/** Celda CSV: comillas si hace falta y sin fórmulas (evita inyección en planillas). */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

function localDateTime(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: businessTimezone(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

export async function ordersCsv(businessId: string): Promise<string> {
  const orders = await prisma.order.findMany({
    where: { businessId, createdAt: { gt: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) } },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
    take: 5000,
  })
  return toCsv([
    ['Fecha', 'Cliente', 'Contacto', 'Detalle', 'Total', 'Estado', 'Pago', 'Medio de pago', 'Nota'],
    ...orders.map((o) => [
      localDateTime(o.createdAt),
      o.contactName,
      o.contactHandle,
      o.items.map((i) => `${i.quantity}x ${i.name}`).join(' + '),
      o.total,
      o.status,
      o.paymentStatus,
      o.paymentMethod ?? '',
      o.note,
    ]),
  ])
}

export async function contactsCsv(businessId: string): Promise<string> {
  const convs = await prisma.conversation.findMany({
    where: { businessId },
    orderBy: { updatedAt: 'desc' },
    take: 5000,
    select: { contactName: true, contactHandle: true, channel: true, status: true, createdAt: true, updatedAt: true, notes: true },
  })
  return toCsv([
    ['Nombre', 'Contacto', 'Canal', 'Estado', 'Primer contacto', 'Última actividad', 'Ficha'],
    ...convs.map((c) => [
      c.contactName, c.contactHandle, c.channel, c.status, localDateTime(c.createdAt), localDateTime(c.updatedAt), c.notes,
    ]),
  ])
}
