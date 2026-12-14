import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { runAgentTool } from '../agentTools'
import {
  createBooking,
  findSlots,
  getAgendaProConfig,
  listLocations,
  matchService,
  phoneFromHandle,
  saveAgendaProConfig,
} from '../integrations/agendapro'
import { listConnections } from '../integrations/connections'
import { addDays } from '../agenda'
import { prisma } from '../db'
import * as store from '../store'
import type { Business, Conversation } from '../types'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const cfg = { apiKey: 'apk_live_test', locationId: 7, locationName: 'Providencia' }

afterEach(() => vi.unstubAllGlobals())

function futureDate(days: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

describe('AgendaPro: cliente de la API', () => {
  it('valida la clave con Bearer y lista los locales activos', async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://connect.agendapro.com/v3/locations?active=true&per_page=100')
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer apk_live_test')
      return json({ data: [{ id: 7, name: 'Providencia', active: true }] })
    })
    expect(await listLocations('apk_live_test', f as unknown as typeof fetch)).toEqual([{ id: 7, name: 'Providencia' }])
  })

  it('traduce una clave rechazada a un mensaje claro', async () => {
    const f = vi.fn(async () => json({ error: 'unauthorized', detail: 'invalid_api_key' }, 401))
    await expect(listLocations('mala', f as unknown as typeof fetch)).rejects.toThrow(/rechazó la clave/)
  })

  it('crea la reserva con la hora local y sufijo Z (como pide AgendaPro)', async () => {
    let sent: Record<string, unknown> = {}
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://connect.agendapro.com/v3/bookings')
      sent = JSON.parse(String(init?.body))
      return json({ id: 991 }, 201)
    })
    const out = await createBooking(
      cfg,
      { serviceId: 3, providerId: 12, date: '2027-01-05', time: '15:00', clientName: 'Ana María Soto', phone: '+56911112222', reference: 'zv-abc/2027-01-05' },
      f as unknown as typeof fetch,
    )
    expect(out.id).toBe(991)
    expect(sent.start_time).toBe('2027-01-05T15:00:00Z')
    expect(sent.location_id).toBe(7)
    expect(sent.client).toEqual({ first_name: 'Ana', last_name: 'María Soto', phone: '+56911112222' })
    expect(sent.external_reference).toBe('zv-abc2027-01-05')
  })

  it('busca horarios día por día, sin horas ya pasadas', async () => {
    const f = vi.fn(async (url: string) => {
      const date = new URL(url).searchParams.get('start_date')
      return json({ data: { slots: [
        { start_time: '09:00', end_time: '09:30', provider_id: 1, provider_name: 'Dani' },
        { start_time: '16:00', end_time: '16:30', provider_id: 2, provider_name: 'Cami' },
      ] }, metadata: { date } })
    })
    const slots = await findSlots(cfg, 3, '2027-01-04', { days: 2, max: 10, nowDate: '2027-01-04', nowTime: '12:00', addDays }, f as unknown as typeof fetch)
    expect(slots.map((s) => `${s.date} ${s.time}`)).toEqual(['2027-01-04 16:00', '2027-01-05 09:00', '2027-01-05 16:00'])
  })

  it('reconoce el servicio aunque el cliente lo escriba sin tilde', () => {
    expect(matchService([{ id: 1, name: 'Depilación láser', price: null, duration: 30 }], 'depilacion')?.id).toBe(1)
    expect(phoneFromHandle('56912345678')).toBe('+56912345678')
    expect(phoneFromHandle('usuario_ig')).toBeUndefined()
  })
})

describe('AgendaPro: el agente agenda allá', () => {
  let business: Business
  let conversation: Conversation
  const DAY = futureDate(10)

  beforeAll(async () => {
    business = await store.createBusiness(
      { agentName: 'Bella', businessName: 'Barbería AP', industry: 'Barbería', description: 'x', goals: 'y', tone: 'cercano', channels: ['whatsapp'], configuredAt: new Date().toISOString() },
      'peluqueria',
    )
    conversation = await store.createConversation({ businessId: business.id, channel: 'whatsapp', contactName: 'Ana', contactHandle: '56933334444' })
    await saveAgendaProConfig(business.id, cfg)
  })

  function fakeAgendaPro(onBooking?: (body: Record<string, unknown>) => void) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const u = new URL(url)
        if (u.pathname === '/v3/services') return json({ data: [{ id: 3, name: 'Corte de pelo', price: '12000', duration: 30, active: true }], pagination: { next_page: null } })
        if (u.pathname === '/v3/available_slots') {
          return json({ data: { slots: u.searchParams.get('start_date') === DAY ? [{ start_time: '15:00', provider_id: 12, provider_name: 'Dani Rojas' }] : [] } })
        }
        if (u.pathname === '/v3/bookings' && init?.method === 'POST') {
          onBooking?.(JSON.parse(String(init.body)))
          return json({ id: 55 }, 201)
        }
        return json({ error: 'not_found' }, 404)
      }),
    )
  }

  it('guarda la conexión cifrada y no la muestra como tienda', async () => {
    expect((await getAgendaProConfig(business.id))?.locationId).toBe(7)
    const row = await prisma.catalogConnection.findFirst({ where: { businessId: business.id, source: 'agendapro' } })
    expect(row?.credentials).not.toContain('apk_live_test')
    expect(await listConnections(business.id)).toEqual([])
  })

  it('consulta los horarios reales de AgendaPro', async () => {
    fakeAgendaPro()
    const out = await runAgentTool({ business, conversation }, 'consultar_disponibilidad', { servicio: 'corte', desde: DAY })
    expect(out).toContain('Corte de pelo')
    expect(out).toContain('15:00 (Dani Rojas)')
  })

  it('reserva en AgendaPro y deja la hora en el panel', async () => {
    let booked: Record<string, unknown> | null = null
    fakeAgendaPro((b) => (booked = b))
    const out = await runAgentTool({ business, conversation }, 'agendar_turno', { servicio: 'Corte de pelo', fecha: DAY, hora: '15:00', nombre_cliente: 'Ana Pérez' })
    expect(out).toContain('Hora agendada')
    expect(out).toContain('Dani Rojas')
    expect(booked!.start_time).toBe(`${DAY}T15:00:00Z`)
    expect(booked!.provider_id).toBe(12)
    expect((booked!.client as { phone: string }).phone).toBe('+56933334444')
    const local = await prisma.appointment.findFirst({ where: { businessId: business.id } })
    expect(local?.professionalName).toBe('Dani Rojas')
    expect(local?.startsAt).toBe(`${DAY}T15:00`)
  })

  it('no reserva si la hora ya se tomó', async () => {
    fakeAgendaPro()
    const out = await runAgentTool({ business, conversation }, 'agendar_turno', { servicio: 'Corte de pelo', fecha: DAY, hora: '10:00', nombre_cliente: 'Ana' })
    expect(out).toContain('ya no está libre')
  })
})
