import { prisma } from '../db'
import { decryptSecret, encryptSecret } from '../secrets'

/**
 * AgendaPro (API pública v3, https://developers.agendapro.com). Muchas
 * peluquerías, barberías, centros de estética y consultas en Chile ya agendan
 * ahí: si el agente tuviera su propia agenda aparte, el negocio quedaría con
 * dos agendas. Con la conexión, el agente consulta los horarios reales de
 * AgendaPro y crea la reserva allá mismo.
 *
 * La clave de API se guarda cifrada en catalog_connections (source
 * «agendapro», sin sincronización automática) junto al local elegido.
 *
 * Fechas: AgendaPro escribe la hora local del local con sufijo «Z», que NO
 * significa UTC (ver su referencia). Por eso se arma «YYYY-MM-DDTHH:mm:00Z»
 * con la hora local tal cual.
 */

export const AGENDAPRO_SOURCE = 'agendapro'
const BASE = 'https://connect.agendapro.com'
const TIMEOUT_MS = 12_000

export class AgendaProError extends Error {}

export interface AgendaProLocation {
  id: number
  name: string
}
export interface AgendaProService {
  id: number
  name: string
  price: string | null
  duration: number | null
}
export interface AgendaProSlot {
  date: string
  time: string
  providerId: number
  providerName: string
}
export interface AgendaProConfig {
  apiKey: string
  locationId: number
  locationName: string
}

type Fetcher = typeof fetch

function messageFor(status: number, body: string): string {
  if (status === 401) return 'AgendaPro rechazó la clave: revisa que esté bien copiada y que el acceso a la API esté activo en tu cuenta.'
  if (status === 403) return 'La clave de AgendaPro no tiene permiso para esto. Crea una clave con acceso completo (o con permisos de agenda, servicios, locales y clientes).'
  if (status === 429) return 'AgendaPro está limitando las consultas por ahora. Intenta de nuevo en un minuto.'
  if (status === 404) return 'AgendaPro no encontró ese local o servicio.'
  return `AgendaPro respondió ${status}${body ? `: ${body.slice(0, 160)}` : ''}`
}

async function call<T>(apiKey: string, path: string, init: RequestInit = {}, fetcher: Fetcher = fetch): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetcher(`${BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json', ...(init.headers ?? {}) },
    })
    const text = await res.text()
    if (!res.ok) throw new AgendaProError(messageFor(res.status, text))
    return (text ? JSON.parse(text) : {}) as T
  } catch (error) {
    if (error instanceof AgendaProError) throw error
    throw new AgendaProError('No se pudo conectar con AgendaPro. Intenta de nuevo en un momento.')
  } finally {
    clearTimeout(timer)
  }
}

/** Valida la clave y devuelve los locales activos (para elegir cuál atiende el agente). */
export async function listLocations(apiKey: string, fetcher?: Fetcher): Promise<AgendaProLocation[]> {
  const res = await call<{ data?: { id: number; name: string; active?: boolean }[] }>(apiKey, '/v3/locations?active=true&per_page=100', {}, fetcher)
  return (res.data ?? []).map((l) => ({ id: l.id, name: l.name }))
}

export async function listServices(cfg: AgendaProConfig, fetcher?: Fetcher): Promise<AgendaProService[]> {
  const out: AgendaProService[] = []
  for (let page = 1; page <= 5; page += 1) {
    const res = await call<{ data?: { id: number; name: string; price?: string | null; duration?: number | null; active?: boolean }[]; pagination?: { next_page: number | null } }>(
      cfg.apiKey,
      `/v3/services?location_ids=${cfg.locationId}&active=true&per_page=100&page=${page}`,
      {},
      fetcher,
    )
    for (const s of res.data ?? []) out.push({ id: s.id, name: s.name, price: s.price ?? null, duration: s.duration ?? null })
    if (!res.pagination?.next_page) break
  }
  return out
}

export async function slotsForDay(cfg: AgendaProConfig, serviceId: number, date: string, fetcher?: Fetcher): Promise<AgendaProSlot[]> {
  const res = await call<{ data?: { slots?: { start_time: string; provider_id: number; provider_name: string }[] } }>(
    cfg.apiKey,
    `/v3/available_slots?location_id=${cfg.locationId}&service_id=${serviceId}&start_date=${date}`,
    {},
    fetcher,
  )
  return (res.data?.slots ?? []).map((s) => ({ date, time: s.start_time.slice(0, 5), providerId: s.provider_id, providerName: s.provider_name }))
}

/** Teléfono en E.164 si el contacto es de WhatsApp (solo dígitos, con +). */
export function phoneFromHandle(handle: string): string | undefined {
  const digits = handle.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : undefined
}

export async function createBooking(
  cfg: AgendaProConfig,
  input: { serviceId: number; providerId: number; date: string; time: string; clientName: string; phone?: string; reference: string },
  fetcher?: Fetcher,
): Promise<{ id: number }> {
  const [first, ...rest] = input.clientName.trim().split(/\s+/)
  const body = {
    location_id: cfg.locationId,
    service_id: input.serviceId,
    provider_id: input.providerId,
    start_time: `${input.date}T${input.time}:00Z`,
    client: { first_name: first || input.clientName, ...(rest.length ? { last_name: rest.join(' ') } : {}), ...(input.phone ? { phone: input.phone } : {}) },
    notes: 'Reservado por el agente de WhatsApp (ZeroVisto).',
    external_reference: input.reference.replace(/[^A-Za-z0-9._~:-]/g, '').slice(0, 128),
    send_mail: true,
    send_whatsapp: false,
  }
  const res = await call<{ id: number }>(cfg.apiKey, '/v3/bookings', { method: 'POST', body: JSON.stringify(body) }, fetcher)
  return { id: res.id }
}

// --- Conexión guardada --------------------------------------------------------------

export async function getAgendaProConfig(businessId: string): Promise<AgendaProConfig | null> {
  const row = await prisma.catalogConnection.findUnique({ where: { businessId_source: { businessId, source: AGENDAPRO_SOURCE } } })
  if (!row) return null
  try {
    const c = JSON.parse(decryptSecret(row.credentials)) as AgendaProConfig
    return c.apiKey && c.locationId ? c : null
  } catch {
    return null
  }
}

export async function saveAgendaProConfig(businessId: string, cfg: AgendaProConfig): Promise<void> {
  const data = { credentials: encryptSecret(JSON.stringify(cfg)), autoSync: false, lastSyncAt: new Date(), lastError: null, lastSummary: { location: cfg.locationName } as object }
  await prisma.catalogConnection.upsert({
    where: { businessId_source: { businessId, source: AGENDAPRO_SOURCE } },
    create: { businessId, source: AGENDAPRO_SOURCE, ...data },
    update: data,
  })
}

export async function deleteAgendaProConfig(businessId: string): Promise<void> {
  await prisma.catalogConnection.deleteMany({ where: { businessId, source: AGENDAPRO_SOURCE } })
}

/** Lo que ve el panel: si hay conexión y con qué local. Nunca la clave. */
export async function agendaProStatus(businessId: string): Promise<{ connected: boolean; locationName: string | null }> {
  const cfg = await getAgendaProConfig(businessId)
  return { connected: !!cfg, locationName: cfg?.locationName ?? null }
}

// --- Para el agente ------------------------------------------------------------------

const norm = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

export function matchService(services: AgendaProService[], name: string): AgendaProService | null {
  const n = norm(name)
  if (!n) return null
  return (
    services.find((s) => norm(s.name) === n) ??
    services.find((s) => norm(s.name).includes(n)) ??
    services.find((s) => n.includes(norm(s.name))) ??
    null
  )
}

export function matchProvider(slots: AgendaProSlot[], name: string): string | null {
  const n = norm(name)
  if (!n) return null
  const names = [...new Set(slots.map((s) => s.providerName))]
  return names.find((p) => norm(p) === n) ?? names.find((p) => norm(p).split(' ')[0] === n) ?? names.find((p) => norm(p).includes(n)) ?? null
}

/** Busca horarios libres día por día (hasta `days` días o `max` horarios). */
export async function findSlots(
  cfg: AgendaProConfig,
  serviceId: number,
  from: string,
  opts: { days: number; max: number; fromTime?: string | null; nowDate: string; nowTime: string; addDays: (d: string, n: number) => string },
  fetcher?: Fetcher,
): Promise<AgendaProSlot[]> {
  const out: AgendaProSlot[] = []
  for (let i = 0; i < opts.days && out.length < opts.max; i += 1) {
    const date = opts.addDays(from, i)
    const day = await slotsForDay(cfg, serviceId, date, fetcher)
    for (const s of day) {
      if (date === opts.nowDate && s.time <= opts.nowTime) continue
      if (opts.fromTime && s.time < opts.fromTime) continue
      out.push(s)
    }
  }
  return out
}
