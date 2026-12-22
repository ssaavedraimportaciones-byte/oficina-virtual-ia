import { prisma } from './db'
import type { Prisma } from './generated/prisma/client'
import { checkOrder, isSoldOut, type RequestedItem } from './catalog'
import { applyIngredientLimits, consumeForOrder, IngredientShortError, loadInventory, onOrderCancelChange } from './inventory'
import { decryptOptional, encryptOptional } from './secrets'
import type { SessionUser } from './auth'
import type {
  AgentConfig,
  Appointment,
  AppointmentStatus,
  Business,
  Channel,
  ChannelCredentials,
  Conversation,
  ConversationStatus,
  DeliveryStatus,
  KnowledgeEntry,
  KnowledgeSource,
  Message,
  MessageSender,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  Professional,
  Service,
  Tone,
  WeekHours,
} from './types'
import { DEFAULT_WEEK_HOURS } from './types'
import type { SetupFacts } from './onboarding'

export const EMPTY_CREDENTIALS: ChannelCredentials = {
  whatsappPhoneNumberId: null,
  whatsappAccessToken: null,
  instagramPageId: null,
  instagramAccessToken: null,
}

// --- Mapeo entre las filas planas de Postgres y los tipos de dominio de la
// app (que anidan config/credentials, como venían del store en JSON). Así
// ningún consumidor —páginas, prompt del agente, herramientas— tuvo que
// cambiar al migrar de archivo a base de datos real. ---

function mapBusiness(row: {
  id: string
  templateId: string
  agentName: string
  businessName: string
  industry: string
  description: string
  goals: string
  tone: string
  channels: string[]
  configuredAt: Date
  whatsappPhoneNumberId: string | null
  whatsappAccessToken: string | null
  instagramPageId: string | null
  instagramAccessToken: string | null
  hours: unknown
  createdAt: Date
  logo?: { updatedAt: Date } | null
  alertPhone: string
}): Business {
  return {
    id: row.id,
    templateId: row.templateId,
    logoVersion: row.logo ? row.logo.updatedAt.getTime() : null,
    alertPhone: row.alertPhone,
    config: {
      agentName: row.agentName,
      businessName: row.businessName,
      industry: row.industry,
      description: row.description,
      goals: row.goals,
      tone: row.tone as Tone,
      channels: row.channels as Channel[],
      configuredAt: row.configuredAt.toISOString(),
    },
    credentials: {
      whatsappPhoneNumberId: row.whatsappPhoneNumberId,
      whatsappAccessToken: row.whatsappAccessToken,
      instagramPageId: row.instagramPageId,
      instagramAccessToken: row.instagramAccessToken,
    },
    hours: (row.hours as WeekHours) ?? DEFAULT_WEEK_HOURS,
    createdAt: row.createdAt.toISOString(),
  }
}

function mapMessage(row: {
  id: string
  sender: string
  text: string
  timestamp: Date
  deliveryStatus?: string | null
}): Message {
  return {
    id: row.id,
    sender: row.sender as MessageSender,
    text: row.text,
    timestamp: row.timestamp.toISOString(),
    ...(row.deliveryStatus ? { deliveryStatus: row.deliveryStatus as DeliveryStatus } : {}),
  }
}

/** Las lecturas acotadas (includeRecent) traen los mensajes del más nuevo al más viejo. */
function isNewestFirst(messages: Array<{ timestamp: Date }>): boolean {
  return messages.length > 1 && messages[0].timestamp.getTime() > messages[messages.length - 1].timestamp.getTime()
}

function mapConversation(row: {
  id: string
  businessId: string
  channel: string
  contactName: string
  contactHandle: string
  status: string
  notes: string
  agentPaused: boolean
  handoffReason: string
  createdAt: Date
  updatedAt: Date
  messages: Array<{ id: string; sender: string; text: string; timestamp: Date; deliveryStatus?: string | null }>
}): Conversation {
  return {
    id: row.id,
    businessId: row.businessId,
    channel: row.channel as Channel,
    contactName: row.contactName,
    contactHandle: row.contactHandle,
    status: row.status as ConversationStatus,
    messages: (isNewestFirst(row.messages) ? row.messages.slice().reverse() : row.messages).map(mapMessage),
    notes: row.notes,
    agentPaused: row.agentPaused,
    handoffReason: row.handoffReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function mapKnowledge(row: {
  id: string
  businessId: string
  title: string
  content: string
  sourceType: string
  sourceUrl: string | null
  updatedAt: Date
}): KnowledgeEntry {
  return {
    id: row.id,
    businessId: row.businessId,
    title: row.title,
    content: row.content,
    sourceType: row.sourceType as KnowledgeSource,
    sourceUrl: row.sourceUrl,
    updatedAt: row.updatedAt.toISOString(),
  }
}

function mapService(row: {
  id: string
  businessId: string
  name: string
  durationMinutes: number
  price: string
}): Service {
  return { ...row }
}

function mapAppointment(row: {
  id: string
  businessId: string
  conversationId: string | null
  serviceId: string | null
  serviceName: string
  professionalId: string | null
  professionalName: string | null
  contactName: string
  contactHandle: string
  startsAt: string
  durationMinutes: number
  status: string
  createdAt: Date
}): Appointment {
  return {
    id: row.id,
    businessId: row.businessId,
    conversationId: row.conversationId,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    professionalId: row.professionalId,
    professionalName: row.professionalName,
    contactName: row.contactName,
    contactHandle: row.contactHandle,
    startsAt: row.startsAt,
    durationMinutes: row.durationMinutes,
    status: row.status as AppointmentStatus,
    createdAt: row.createdAt.toISOString(),
  }
}

function mapProduct(row: {
  id: string
  businessId: string
  name: string
  price: number
  stock: number | null
  active: boolean
  featured: boolean
  image?: { updatedAt: Date } | null
}): Product {
  const { image, ...rest } = row
  return { ...rest, imageVersion: image ? image.updatedAt.getTime() : null }
}

/** Sin los bytes: listar el catálogo solo necesita saber si hay foto y de cuándo es. */
const WITH_IMAGE_VERSION = { image: { select: { updatedAt: true } } } as const

export function mapOrder(row: {
  id: string
  businessId: string
  conversationId: string | null
  contactName: string
  contactHandle: string
  total: number
  note: string
  status: string
  createdAt: Date
  paymentStatus: string
  paymentMethod: string | null
  paymentDeadline: Date | null
  paymentLink: string | null
  paidAt: Date | null
  kitchenPrintedAt: Date | null
  receiptCheck?: unknown
  items: Array<{ productId: string; name: string; unitPrice: number; quantity: number }>
}): Order {
  return {
    id: row.id,
    businessId: row.businessId,
    conversationId: row.conversationId,
    contactName: row.contactName,
    contactHandle: row.contactHandle,
    items: row.items.map((i) => ({
      productId: i.productId,
      name: i.name,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
    })),
    total: row.total,
    note: row.note,
    status: row.status as OrderStatus,
    createdAt: row.createdAt.toISOString(),
    paymentStatus: row.paymentStatus as PaymentStatus,
    paymentMethod: row.paymentMethod as PaymentMethod | null,
    paymentDeadline: row.paymentDeadline?.toISOString() ?? null,
    paymentLink: row.paymentLink,
    paidAt: row.paidAt?.toISOString() ?? null,
    kitchenPrintedAt: row.kitchenPrintedAt?.toISOString() ?? null,
    receiptCheck: row.receiptCheck ? (row.receiptCheck as Order['receiptCheck']) : null,
  }
}

// --- Negocios (tenants) ---

/** Sin los bytes: listar negocios solo necesita saber si hay logo y de cuándo es. */
const WITH_LOGO_VERSION = { logo: { select: { updatedAt: true } } } as const

export async function listBusinesses(): Promise<Business[]> {
  const rows = await prisma.business.findMany({ orderBy: { businessName: 'asc' }, include: WITH_LOGO_VERSION })
  return rows.map(mapBusiness)
}

/** Negocios que puede ver un usuario: todos si es admin de plataforma, solo los suyos si no. */
export async function listBusinessesForUser(user: SessionUser): Promise<Business[]> {
  if (user.role === 'PLATFORM_ADMIN') return listBusinesses()

  const ids = user.businesses.map((b) => b.businessId)
  if (ids.length === 0) return []

  const rows = await prisma.business.findMany({
    where: { id: { in: ids } },
    orderBy: { businessName: 'asc' },
    include: WITH_LOGO_VERSION,
  })
  return rows.map(mapBusiness)
}

export async function getBusiness(id: string): Promise<Business | null> {
  const row = await prisma.business.findUnique({ where: { id }, include: WITH_LOGO_VERSION })
  return row ? mapBusiness(row) : null
}

export async function createBusiness(config: AgentConfig, templateId: string): Promise<Business> {
  const row = await prisma.business.create({
    data: {
      templateId,
      agentName: config.agentName,
      businessName: config.businessName,
      industry: config.industry,
      description: config.description,
      goals: config.goals,
      tone: config.tone,
      channels: config.channels,
      hours: DEFAULT_WEEK_HOURS as unknown as Prisma.InputJsonValue,
    },
  })
  return mapBusiness(row)
}

export async function updateBusinessConfig(id: string, config: AgentConfig): Promise<Business> {
  const row = await prisma.business.update({
    where: { id },
    data: {
      agentName: config.agentName,
      businessName: config.businessName,
      industry: config.industry,
      description: config.description,
      goals: config.goals,
      tone: config.tone,
      channels: config.channels,
    },
  })
  return mapBusiness(row)
}

export async function setAlertPhone(id: string, alertPhone: string): Promise<Business> {
  const row = await prisma.business.update({ where: { id }, data: { alertPhone }, include: WITH_LOGO_VERSION })
  return mapBusiness(row)
}

/** Los tokens se guardan cifrados; los IDs de cuenta no son secretos. */
export async function updateBusinessCredentials(
  id: string,
  credentials: ChannelCredentials,
): Promise<Business> {
  const row = await prisma.business.update({
    where: { id },
    data: {
      whatsappPhoneNumberId: credentials.whatsappPhoneNumberId,
      whatsappAccessToken: encryptOptional(credentials.whatsappAccessToken),
      instagramPageId: credentials.instagramPageId,
      instagramAccessToken: encryptOptional(credentials.instagramAccessToken),
    },
  })
  return mapBusiness(row)
}

/**
 * Credenciales listas para usar contra la API de Meta, con los tokens
 * descifrados. Se usa solo en el servidor, al momento de enviar un mensaje.
 */
export function decryptCredentials(credentials: ChannelCredentials): ChannelCredentials {
  return {
    ...credentials,
    whatsappAccessToken: decryptOptional(credentials.whatsappAccessToken),
    instagramAccessToken: decryptOptional(credentials.instagramAccessToken),
  }
}

export async function updateBusinessHours(id: string, hours: WeekHours): Promise<Business> {
  const row = await prisma.business.update({
    where: { id },
    data: { hours: hours as unknown as Prisma.InputJsonValue },
  })
  return mapBusiness(row)
}

export async function deleteBusiness(id: string): Promise<void> {
  // Conversaciones, conocimiento, servicios, horas agendadas, productos y pedidos
  // cuelgan de Business con onDelete: Cascade en el schema.
  await prisma.business.delete({ where: { id } })
}

/** Qué negocio tiene conectado ese número/cuenta, si alguno (sin fallback). */
export async function findChannelOwner(
  channel: 'whatsapp' | 'instagram',
  channelId: string,
): Promise<string | null> {
  const row = await prisma.business.findFirst({
    where: channel === 'whatsapp' ? { whatsappPhoneNumberId: channelId } : { instagramPageId: channelId },
    select: { id: true },
  })
  return row?.id ?? null
}

/**
 * Encuentra a qué negocio pertenece un mensaje entrante, según el número de
 * WhatsApp o la cuenta de Instagram a la que le escribieron. Es lo que permite
 * que un mismo webhook atienda a todos los clientes de la plataforma.
 */
export async function findBusinessByChannelId(
  channel: 'whatsapp' | 'instagram',
  channelId: string,
): Promise<Business | null> {
  const match = await prisma.business.findFirst({
    where:
      channel === 'whatsapp'
        ? { whatsappPhoneNumberId: channelId }
        : { instagramPageId: channelId },
  })
  if (match) return mapBusiness(match)

  // Modo de un solo negocio (instalación propia, no SaaS): si hay un único
  // negocio y todavía no cargó el ID del canal, se le atribuyen los mensajes.
  // Apagado por defecto: en multi-empresa, todos los números conectados a la
  // app de Meta mandan al mismo webhook, y esto le haría contestar a la
  // empresa equivocada los mensajes de un número que todavía no está cargado.
  if (process.env.SINGLE_BUSINESS_MODE !== 'true') return null
  const [only, count] = await Promise.all([
    prisma.business.findFirst(),
    prisma.business.count(),
  ])
  if (count === 1 && only) return mapBusiness(only)
  return null
}

// --- Conversaciones ---

const CONVERSATION_INCLUDE = { messages: { orderBy: { timestamp: 'asc' as const } } }

/**
 * Cuántos mensajes recientes lee el agente de una conversación. El modelo usa 40 (MAX_HISTORY_MESSAGES)
 * y la ficha del contacto resume lo anterior: traer cientos de mensajes en cada lectura solo cuesta.
 */
export const AGENT_MESSAGE_WINDOW = 60

/** Los últimos `limit` mensajes (se leen del final y se reordenan en `mapConversation`). */
function includeRecent(limit: number) {
  return { messages: { orderBy: { timestamp: 'desc' as const }, take: limit } }
}

export async function listConversations(businessId: string): Promise<Conversation[]> {
  const rows = await prisma.conversation.findMany({
    where: { businessId },
    orderBy: { updatedAt: 'desc' },
    include: CONVERSATION_INCLUDE,
  })
  return rows.map(mapConversation)
}

/**
 * Borra varias conversaciones (y sus mensajes, en cascada) de UN negocio. El
 * filtro por businessId es la defensa: un id de otro negocio en la lista
 * simplemente no se borra. Las horas, pedidos y reservas que salieron de esas
 * conversaciones quedan: solo guardan el id, no cuelgan de ella.
 */
export async function deleteConversations(businessId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const { count } = await prisma.conversation.deleteMany({ where: { businessId, id: { in: ids } } })
  return count
}

/** Para el badge de "atención" en /panel: cuántas conversaciones siguen abiertas. */
export async function countOpenConversations(businessId: string): Promise<number> {
  return prisma.conversation.count({ where: { businessId, status: 'abierta' } })
}

/**
 * Conversaciones abiertas de varios negocios de una vez. La lista de negocios
 * lo pedía uno por uno, y un administrador de plataforma los ve todos.
 */
export async function countOpenConversationsByBusiness(
  businessIds: string[],
): Promise<Map<string, number>> {
  if (businessIds.length === 0) return new Map()
  const rows = await prisma.conversation.groupBy({
    by: ['businessId'],
    where: { businessId: { in: businessIds }, status: 'abierta' },
    _count: { _all: true },
  })
  return new Map(rows.map((r) => [r.businessId, r._count._all]))
}

export async function getConversation(id: string, recent?: number): Promise<Conversation | null> {
  const row = await prisma.conversation.findUnique({
    where: { id },
    include: recent ? includeRecent(recent) : CONVERSATION_INCLUDE,
  })
  return row ? mapConversation(row) : null
}

export async function findConversationByContact(
  businessId: string,
  channel: Conversation['channel'],
  contactHandle: string,
  recent?: number,
): Promise<Conversation | null> {
  const row = await prisma.conversation.findUnique({
    where: { businessId_channel_contactHandle: { businessId, channel, contactHandle } },
    include: recent ? includeRecent(recent) : CONVERSATION_INCLUDE,
  })
  return row ? mapConversation(row) : null
}

export async function createConversation(
  input: Pick<Conversation, 'businessId' | 'channel' | 'contactName' | 'contactHandle'>,
  recent?: number,
): Promise<Conversation> {
  const row = await prisma.conversation.create({
    data: { ...input, status: 'abierta', notes: '' },
    include: recent ? includeRecent(recent) : CONVERSATION_INCLUDE,
  })
  return mapConversation(row)
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === 'P2002'
}

/**
 * Busca la conversación del contacto o la crea. Si el contacto manda dos
 * mensajes seguidos apenas escribe por primera vez, llegan dos webhooks en
 * paralelo y los dos intentan crearla: el segundo choca con la restricción
 * única y se queda con la que creó el primero, en vez de fallar sin contestar.
 */
export async function findOrCreateConversation(
  input: Pick<Conversation, 'businessId' | 'channel' | 'contactName' | 'contactHandle'>,
  recent?: number,
): Promise<{ conversation: Conversation; created: boolean }> {
  const existing = await findConversationByContact(input.businessId, input.channel, input.contactHandle, recent)
  if (existing) return { conversation: existing, created: false }
  try {
    return { conversation: await createConversation(input, recent), created: true }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    const winner = await findConversationByContact(input.businessId, input.channel, input.contactHandle, recent)
    if (!winner) throw error
    return { conversation: winner, created: false }
  }
}

export async function appendMessage(
  conversationId: string,
  message: Omit<Message, 'id' | 'timestamp'> & { externalId?: string },
  recent?: number,
): Promise<Conversation> {
  const row = await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      updatedAt: new Date(),
      messages: {
        create: { sender: message.sender, text: message.text, externalId: message.externalId },
      },
    },
    include: recent ? includeRecent(recent) : CONVERSATION_INCLUDE,
  })
  return mapConversation(row)
}

/**
 * Guarda un mensaje entrante de WhatsApp/Instagram solo si no se procesó
 * antes. Devuelve null si ya existía: Meta reintenta el webhook cuando no
 * recibe el 200 a tiempo, y sin esto el agente contestaría (y reservaría, o
 * cargaría un pedido) dos veces por el mismo mensaje.
 */
export async function appendIncomingMessage(
  conversationId: string,
  text: string,
  externalId: string | undefined,
  recent?: number,
): Promise<{ conversation: Conversation; messageId: string } | null> {
  try {
    const [message] = await prisma.$transaction([
      prisma.message.create({
        data: { conversationId, sender: 'contact', text, externalId },
        select: { id: true },
      }),
      prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } }),
    ])
    const conversation = await getConversation(conversationId, recent)
    if (!conversation) throw new Error('La conversación desapareció mientras se guardaba el mensaje')
    return { conversation, messageId: message.id }
  } catch (error) {
    if (externalId && isUniqueViolation(error)) return null
    throw error
  }
}

/** Meta puede avisar en desorden: un estado nunca retrocede, y lo entregado ya no puede fallar. */
const DELIVERY_REPLACES: Record<DeliveryStatus, DeliveryStatus[]> = {
  sent: [],
  delivered: ['sent', 'failed'],
  read: ['sent', 'delivered', 'failed'],
  failed: ['sent'],
}

export function isDeliveryStatus(value: unknown): value is DeliveryStatus {
  return typeof value === 'string' && Object.hasOwn(DELIVERY_REPLACES, value)
}

/** Guarda el estado de entrega de un mensaje enviado por este negocio (por su wamid). */
export async function setDeliveryStatus(businessId: string, externalId: string, status: DeliveryStatus): Promise<void> {
  await prisma.message.updateMany({
    where: {
      externalId,
      sender: { not: 'contact' },
      conversation: { businessId },
      OR: [{ deliveryStatus: null }, { deliveryStatus: { in: DELIVERY_REPLACES[status] } }],
    },
    data: { deliveryStatus: status },
  })
}

/**
 * Pausa o reactiva al agente en una conversación. Pausado, los mensajes del
 * cliente se siguen guardando pero nadie contesta automáticamente: responde
 * una persona desde el panel.
 */
export async function setAgentPaused(
  conversationId: string,
  paused: boolean,
  reason = '',
): Promise<Conversation> {
  // `agentPausedAt` marca cuándo empezó la pausa: si ya estaba pausada, no se corre.
  const [, row] = await prisma.$transaction([
    prisma.conversation.updateMany({
      where: { id: conversationId, ...(paused ? { agentPaused: false } : {}) },
      data: { agentPausedAt: paused ? new Date() : null },
    }),
    prisma.conversation.update({
      where: { id: conversationId },
      data: { agentPaused: paused, handoffReason: paused ? reason : '' },
      include: CONVERSATION_INCLUDE,
    }),
  ])
  return mapConversation(row)
}

export async function setConversationNotes(
  conversationId: string,
  notes: string,
): Promise<Conversation> {
  const row = await prisma.conversation.update({
    where: { id: conversationId },
    data: { notes },
    include: CONVERSATION_INCLUDE,
  })
  return mapConversation(row)
}

export async function setConversationStatus(
  conversationId: string,
  status: Conversation['status'],
): Promise<Conversation> {
  const row = await prisma.conversation.update({
    where: { id: conversationId },
    data: { status, updatedAt: new Date() },
    include: CONVERSATION_INCLUDE,
  })
  return mapConversation(row)
}

// --- Agenda: servicios y horas agendadas ---

export async function listServices(businessId: string): Promise<Service[]> {
  const rows = await prisma.service.findMany({ where: { businessId } })
  return rows.map(mapService)
}

export async function addService(
  input: Pick<Service, 'businessId' | 'name' | 'durationMinutes' | 'price'>,
): Promise<Service> {
  const row = await prisma.service.create({ data: input })
  return mapService(row)
}

export async function deleteService(id: string): Promise<void> {
  await prisma.service.delete({ where: { id } }).catch(() => {})
}

export async function listProfessionals(businessId: string): Promise<Professional[]> {
  const rows = await prisma.professional.findMany({ where: { businessId }, orderBy: { createdAt: 'asc' } })
  return rows.map((r) => ({ id: r.id, businessId: r.businessId, name: r.name }))
}

export async function addProfessional(businessId: string, name: string): Promise<Professional> {
  const row = await prisma.professional.create({ data: { businessId, name } })
  return { id: row.id, businessId: row.businessId, name: row.name }
}

export async function deleteProfessional(id: string): Promise<void> {
  await prisma.professional.delete({ where: { id } }).catch(() => {})
}

export async function getProfessionalBusinessId(id: string): Promise<string | null> {
  const row = await prisma.professional.findUnique({ where: { id }, select: { businessId: true } })
  return row?.businessId ?? null
}

/** `from` (YYYY-MM-DD): solo las citas de ese día en adelante; las pasadas no cambian ninguna disponibilidad. */
export async function listAppointments(businessId: string, opts?: { from?: string }): Promise<Appointment[]> {
  const rows = await prisma.appointment.findMany({
    where: { businessId, ...(opts?.from ? { startsAt: { gte: `${opts.from}T00:00` } } : {}) },
    orderBy: { startsAt: 'asc' },
  })
  return rows.map(mapAppointment)
}

export type AppointmentDraft = Omit<Appointment, 'id' | 'status' | 'createdAt' | 'professionalId' | 'professionalName'> & {
  professionalId?: string | null
  professionalName?: string | null
}

export type BookingDecision = { ok: true; appointment: AppointmentDraft } | { ok: false; reason: string }

/**
 * Reserva sin carreras: dentro de una transacción y con un candado por negocio (consultivo de Postgres,
 * no pide migración) se leen las citas vigentes, se decide si la hora sigue libre y se guarda. Dos
 * clientes que piden la misma hora a la vez ya no ven los dos "libre": el segundo espera el candado,
 * lee la cita del primero y recibe el rechazo. `decide` es síncrona a propósito (no mantiene la
 * transacción abierta esperando a nadie).
 */
export async function bookAppointmentAtomic(
  businessId: string,
  fromDate: string,
  decide: (existing: Appointment[]) => BookingDecision,
): Promise<{ ok: true; appointment: Appointment } | { ok: false; reason: string }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`zv-appt:${businessId}`}))`
    const rows = await tx.appointment.findMany({
      where: { businessId, startsAt: { gte: `${fromDate}T00:00` } },
      orderBy: { startsAt: 'asc' },
    })
    const decision = decide(rows.map(mapAppointment))
    if (!decision.ok) return decision
    const row = await tx.appointment.create({ data: { ...decision.appointment, status: 'confirmado' } })
    return { ok: true as const, appointment: mapAppointment(row) }
  })
}

export async function addAppointment(
  input: Omit<Appointment, 'id' | 'status' | 'createdAt' | 'professionalId' | 'professionalName'> & {
    professionalId?: string | null
    professionalName?: string | null
  },
): Promise<Appointment> {
  const row = await prisma.appointment.create({
    data: { ...input, status: 'confirmado' },
  })
  return mapAppointment(row)
}

export async function cancelAppointment(id: string): Promise<Appointment> {
  const row = await prisma.appointment.update({
    where: { id },
    data: { status: 'cancelado' },
  })
  return mapAppointment(row)
}

// --- Catálogo y pedidos ---

export async function listProducts(businessId: string): Promise<Product[]> {
  const rows = await prisma.product.findMany({ where: { businessId }, include: WITH_IMAGE_VERSION })
  return rows.map(mapProduct)
}

/**
 * El catálogo tal como se puede vender ahora: si el local usa inventario de
 * materia prima, cada producto con receta muestra lo que alcanzan sus
 * ingredientes (y queda agotado si falta uno). Es lo que ve el agente.
 */
export async function listSellableProducts(businessId: string): Promise<Product[]> {
  const [products, inventory] = await Promise.all([listProducts(businessId), loadInventory(businessId)])
  return inventory ? applyIngredientLimits(products, inventory.ingredients, inventory.recipes) : products
}

export async function addProduct(
  input: Pick<Product, 'businessId' | 'name' | 'price' | 'stock'>,
): Promise<Product> {
  const row = await prisma.product.create({
    data: { ...input, active: true },
    include: WITH_IMAGE_VERSION,
  })
  return mapProduct(row)
}

export async function updateProduct(
  id: string,
  update: Partial<Pick<Product, 'name' | 'price' | 'stock' | 'active' | 'featured'>>,
): Promise<Product> {
  const row = await prisma.product.update({ where: { id }, data: update, include: WITH_IMAGE_VERSION })
  return mapProduct(row)
}

// --- Fotos de productos ---

export interface ProductImageData {
  contentType: string
  data: Buffer
  updatedAt: Date
}

export async function getProductImage(productId: string): Promise<ProductImageData | null> {
  const row = await prisma.productImage.findUnique({ where: { productId } })
  return row ? { contentType: row.contentType, data: Buffer.from(row.data), updatedAt: row.updatedAt } : null
}

export async function setProductImage(
  productId: string,
  image: { contentType: string; data: Buffer },
): Promise<number> {
  const bytes = new Uint8Array(image.data)
  const row = await prisma.productImage.upsert({
    where: { productId },
    create: { productId, contentType: image.contentType, data: bytes },
    update: { contentType: image.contentType, data: bytes },
  })
  return row.updatedAt.getTime()
}

export async function deleteProductImage(productId: string): Promise<void> {
  await prisma.productImage.delete({ where: { productId } }).catch(() => {})
}

// --- Logo del negocio ---

export interface BusinessLogoData {
  contentType: string
  data: Buffer
  updatedAt: Date
}

export async function getBusinessLogo(businessId: string): Promise<BusinessLogoData | null> {
  const row = await prisma.businessLogo.findUnique({ where: { businessId } })
  return row ? { contentType: row.contentType, data: Buffer.from(row.data), updatedAt: row.updatedAt } : null
}

export async function setBusinessLogo(
  businessId: string,
  image: { contentType: string; data: Buffer },
): Promise<number> {
  const bytes = new Uint8Array(image.data)
  const row = await prisma.businessLogo.upsert({
    where: { businessId },
    create: { businessId, contentType: image.contentType, data: bytes },
    update: { contentType: image.contentType, data: bytes },
  })
  return row.updatedAt.getTime()
}

export async function deleteBusinessLogo(businessId: string): Promise<void> {
  await prisma.businessLogo.delete({ where: { businessId } }).catch(() => {})
}

export async function deleteProduct(id: string): Promise<void> {
  await prisma.product.delete({ where: { id } }).catch(() => {})
}

export async function listOrders(businessId: string): Promise<Order[]> {
  const rows = await prisma.order.findMany({
    where: { businessId },
    orderBy: { createdAt: 'desc' },
    include: { items: true },
  })
  return rows.map(mapOrder)
}

export type CreateOrderResult = { ok: true; order: Order } | { ok: false; reason: string }

class StockRaceError extends Error {}

/** Ventana en que un pedido idéntico de la misma conversación se considera repetido. */
const DUPLICATE_ORDER_WINDOW_MS = 2 * 60_000

/**
 * Crea el pedido y descuenta el stock dentro de una transacción, con un UPDATE
 * condicional por producto (`stock >= cantidad`) en vez de leer-y-luego-escribir.
 * Eso es lo que de verdad evita la sobreventa con varias instancias del server
 * pegándole a la misma base al mismo tiempo: si dos pedidos compiten por la
 * última unidad, el UPDATE de uno de los dos afecta 0 filas y se aborta con un
 * mensaje claro, en vez de que ambos "vean" stock disponible y lo descuenten
 * los dos.
 */
export async function createOrder(input: {
  businessId: string
  conversationId: string | null
  contactName: string
  contactHandle: string
  requested: RequestedItem[]
  note: string
}): Promise<CreateOrderResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      // Candado por conversación: dos "crear_pedido" simultáneos (el modelo repite la llamada o reintenta)
      // se ordenan en vez de correr juntos, y el segundo ve al primero en la guardia de duplicados.
      if (input.conversationId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`zv-order:${input.conversationId}`}))`
      }
      // Solo los productos activos: un inactivo no se puede pedir de todos modos.
      const stored = (await tx.product.findMany({ where: { businessId: input.businessId, active: true } })).map(mapProduct)
      // Con inventario de materia prima, el stock que se valida es lo que
      // alcanzan los ingredientes; el stock propio del producto sigue aparte.
      const inventory = await loadInventory(input.businessId, tx)
      const products = inventory ? applyIngredientLimits(stored, inventory.ingredients, inventory.recipes) : stored
      const storedStock = new Map(stored.map((p) => [p.id, p.stock]))

      const check = checkOrder(products, input.requested)
      if (!check.ok) return check

      // Pedido idéntico (mismos productos y cantidades) en la misma conversación hace poco: es el mismo
      // pedido repetido, no uno nuevo. Se rechaza antes de descontar stock una segunda vez.
      if (input.conversationId) {
        const signature = (lines: { productId: string; quantity: number }[]) =>
          lines.map((l) => `${l.productId}x${l.quantity}`).sort().join('|')
        const wanted = signature(check.items.map(({ product, quantity }) => ({ productId: product.id, quantity })))
        const recent = await tx.order.findMany({
          where: {
            businessId: input.businessId,
            conversationId: input.conversationId,
            // Uno ya entregado o cancelado no cuenta: repetir el mismo pedido después de recibirlo es una compra nueva.
            status: { notIn: ['cancelado', 'entregado'] },
            createdAt: { gte: new Date(Date.now() - DUPLICATE_ORDER_WINDOW_MS) },
          },
          include: { items: true },
        })
        const same = recent.find((o) => signature(o.items) === wanted)
        if (same) {
          return {
            ok: false as const,
            reason: `Ese mismo pedido ya quedó registrado hace un momento a nombre de ${same.contactName} (total $${same.total.toLocaleString('es-CL')}). No lo registres de nuevo: confírmaselo al cliente con ese total. Si quiere otro pedido distinto, agrégalo aparte.`,
          }
        }
      }

      for (const { product, quantity } of check.items) {
        if (storedStock.get(product.id) == null) continue
        const updated = await tx.product.updateMany({
          where: { id: product.id, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        })
        if (updated.count === 0) {
          throw new StockRaceError(
            `"${product.name}" se quedó sin stock justo ahora. Vuelve a consultar el catálogo.`,
          )
        }
      }

      const row = await tx.order.create({
        data: {
          businessId: input.businessId,
          conversationId: input.conversationId,
          contactName: input.contactName,
          contactHandle: input.contactHandle,
          total: check.total,
          note: input.note,
          status: 'pendiente',
          items: {
            create: check.items.map(({ product, quantity }) => ({
              productId: product.id,
              name: product.name,
              unitPrice: product.price,
              quantity,
            })),
          },
        },
        include: { items: true },
      })

      if (inventory) {
        await consumeForOrder(
          tx,
          input.businessId,
          row.id,
          check.items.map(({ product, quantity }) => ({ productId: product.id, quantity })),
          inventory.recipes,
          inventory.ingredients,
        )
      }

      return { ok: true, order: mapOrder(row) }
    })
  } catch (error) {
    if (error instanceof StockRaceError || error instanceof IngredientShortError) return { ok: false, reason: error.message }
    throw error
  }
}

export async function setOrderStatus(id: string, status: Order['status']): Promise<Order> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } })

    // Cancelar devuelve las unidades al stock; volver a activarlo las descuenta
    // de nuevo, para que el inventario no quede desfasado por un cambio de estado.
    const wasCancelled = existing.status === 'cancelado'
    const willCancel = status === 'cancelado'
    if (wasCancelled !== willCancel) {
      const delta = willCancel ? 1 : -1
      for (const item of existing.items) {
        // updateMany, no update: el producto puede haber sido borrado.
        await tx.product.updateMany({
          where: { id: item.productId, stock: { not: null } },
          data: { stock: { increment: item.quantity * delta } },
        })
      }
      // Un update no puede dejar el stock negativo si canceló dos veces
      // seguidas por error: se recorta a 0 como piso.
      if (willCancel) {
        await tx.product.updateMany({
          where: { businessId: existing.businessId, stock: { lt: 0 } },
          data: { stock: 0 },
        })
      }
      // La materia prima que usó el pedido vuelve (o se descuenta de nuevo).
      await onOrderCancelChange(
        tx,
        existing.businessId,
        existing.id,
        willCancel,
        existing.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      )
    }

    const row = await tx.order.update({
      where: { id },
      data: { status },
      include: { items: true },
    })
    return mapOrder(row)
  })
}

export interface BusinessOverview {
  business: Business
  conversationCount: number
  messageCount: number
  knowledgeCount: number
  pendingOrders: number
  soldOutProducts: number
  /** Ingredientes agotados o bajo el mínimo (solo con inventario de materia prima). */
  ingredientsToRestock: number
  /** Lo que el local tiene activo, en palabras, para el panel del dueño de la plataforma. */
  services: string[]
  lastActivityAt: string | null
}

type ServiceFacts = {
  services: number
  products: number
  tables: boolean
  sales: {
    paymentsEnabled: boolean
    mercadoPagoToken: string | null
    autoConfirmReceipts: boolean
    ordersOnlyInHours: boolean
    preorderMinutes: number
    orderCutoffMinutes: number
    kitchenEnabled: boolean
    ingredientsEnabled: boolean
    stockAlertsEnabled: boolean
  } | null
}

/** Los servicios activos de un local, con el mismo nombre que ve el local en su panel. */
export function describeServices(f: ServiceFacts): string[] {
  const out: string[] = []
  if (f.services > 0) out.push('Agenda')
  if (f.tables) out.push('Reservas de mesa')
  if (f.products > 0) out.push('Pedidos')
  const s = f.sales
  if (!s) return out
  if (s.paymentsEnabled) out.push('Cobro antes de preparar')
  if (s.mercadoPagoToken) out.push('Mercado Pago')
  if (s.autoConfirmReceipts) out.push('Comprobantes automáticos')
  if (s.ordersOnlyInHours) {
    const extra = [s.preorderMinutes ? `desde ${s.preorderMinutes} min antes` : '', s.orderCutoffMinutes ? `hasta ${s.orderCutoffMinutes} min antes de cerrar` : '']
      .filter(Boolean)
      .join(', ')
    out.push(`Horario de pedidos${extra ? ` (${extra})` : ''}`)
  }
  if (s.kitchenEnabled) out.push('Ticket de cocina')
  if (s.ingredientsEnabled) out.push('Inventario de materia prima')
  if (s.stockAlertsEnabled) out.push('Avisos de stock')
  return out
}

/**
 * Resumen de toda la plataforma para el panel de administración.
 *
 * Son seis consultas agregadas y no seis POR NEGOCIO: con una consulta por
 * negocio la pantalla crecía en costo a medida que entraban clientes (con 100
 * negocios eran más de 600 consultas por carga, y la página no terminaba de
 * abrir). Acá el número de consultas no depende de cuántos negocios haya.
 */
export async function getAdminOverview(): Promise<BusinessOverview[]> {
  const [businesses, conversations, messages, knowledge, orders, products] = await Promise.all([
    prisma.business.findMany({ include: WITH_LOGO_VERSION }),
    prisma.conversation.groupBy({
      by: ['businessId'],
      _count: { _all: true },
      _max: { updatedAt: true },
    }),
    // Los mensajes cuelgan de la conversación, no del negocio, así que el
    // conteo por negocio necesita el join; no lleva datos de nadie, es fija.
    prisma.$queryRaw<{ businessId: string; total: bigint }[]>`
      SELECT c."businessId" AS "businessId", COUNT(m.id) AS total
      FROM messages m JOIN conversations c ON c.id = m."conversationId"
      GROUP BY c."businessId"
    `,
    prisma.knowledgeEntry.groupBy({ by: ['businessId'], _count: { _all: true } }),
    prisma.order.groupBy({
      by: ['businessId'],
      where: { status: 'pendiente' },
      _count: { _all: true },
    }),
    prisma.product.groupBy({
      by: ['businessId'],
      where: { active: true, stock: { lte: 0 } },
      _count: { _all: true },
    }),
  ])

  const countBy = (rows: { businessId: string; _count: { _all: number } }[]) =>
    new Map(rows.map((r) => [r.businessId, r._count._all]))

  const conversationCounts = countBy(conversations)
  const lastActivity = new Map(
    conversations.map((r) => [r.businessId, r._max.updatedAt?.toISOString() ?? null]),
  )
  const messageCounts = new Map(messages.map((r) => [r.businessId, Number(r.total)]))
  const knowledgeCounts = countBy(knowledge)
  const pendingOrderCounts = countBy(orders)
  const soldOutCounts = countBy(products)

  // Servicios activos de cada local (una consulta por tipo, no por negocio).
  const [salesRows, serviceRows, productRows, tableRows, restockRows] = await Promise.all([
    prisma.salesSettings.findMany(),
    prisma.service.groupBy({ by: ['businessId'], _count: { _all: true } }),
    prisma.product.groupBy({ by: ['businessId'], _count: { _all: true } }),
    prisma.$queryRaw<{ businessId: string }[]>`
      SELECT DISTINCT f."businessId" AS "businessId"
      FROM floor_elements e JOIN floors f ON f.id = e."floorId"
      WHERE e.kind = 'mesa' AND e.reservable AND e.seats > 0
    `,
    prisma.$queryRaw<{ businessId: string; total: bigint }[]>`
      SELECT "businessId", COUNT(*) AS total FROM ingredients
      WHERE stock <= 0 OR ("minStock" > 0 AND stock <= "minStock")
      GROUP BY "businessId"
    `,
  ])
  const salesBy = new Map(salesRows.map((r) => [r.businessId, r]))
  const serviceCounts = countBy(serviceRows)
  const productCounts = countBy(productRows)
  const withTables = new Set(tableRows.map((r) => r.businessId))
  const restockCounts = new Map(restockRows.map((r) => [r.businessId, Number(r.total)]))

  // Locales con inventario de materia prima: un producto también está agotado
  // si le falta un ingrediente. Son pocos, así que se recalculan aparte.
  for (const row of salesRows.filter((r) => r.ingredientsEnabled)) {
    const sellable = await listSellableProducts(row.businessId)
    soldOutCounts.set(row.businessId, sellable.filter((p) => p.active && isSoldOut(p)).length)
  }

  return businesses
    .map((business) => ({
      business: mapBusiness(business),
      conversationCount: conversationCounts.get(business.id) ?? 0,
      messageCount: messageCounts.get(business.id) ?? 0,
      knowledgeCount: knowledgeCounts.get(business.id) ?? 0,
      pendingOrders: pendingOrderCounts.get(business.id) ?? 0,
      soldOutProducts: soldOutCounts.get(business.id) ?? 0,
      ingredientsToRestock: salesBy.get(business.id)?.ingredientsEnabled ? (restockCounts.get(business.id) ?? 0) : 0,
      services: describeServices({
        services: serviceCounts.get(business.id) ?? 0,
        products: productCounts.get(business.id) ?? 0,
        tables: withTables.has(business.id),
        sales: salesBy.get(business.id) ?? null,
      }),
      lastActivityAt: lastActivity.get(business.id) ?? null,
    }))
    .sort((a, b) => (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? ''))
}

export interface BusinessAnalytics {
  conversationCount: number
  openConversations: number
  messageCount: number
  appointmentCount: number
  confirmedAppointments: number
  orderCount: number
  pendingOrders: number
  revenueTotal: number
  soldOutProducts: number
  knowledgeCount: number
}

/** Resumen para la pestaña "Resumen" del dueño de UN negocio (no toda la plataforma). */
export async function getBusinessAnalytics(businessId: string): Promise<BusinessAnalytics> {
  const [
    conversationCount,
    openConversations,
    messageCount,
    appointmentCount,
    confirmedAppointments,
    orderCount,
    pendingOrders,
    revenueAgg,
    soldOutProducts,
    knowledgeCount,
  ] = await Promise.all([
    prisma.conversation.count({ where: { businessId } }),
    prisma.conversation.count({ where: { businessId, status: 'abierta' } }),
    prisma.message.count({ where: { conversation: { businessId } } }),
    prisma.appointment.count({ where: { businessId } }),
    prisma.appointment.count({ where: { businessId, status: 'confirmado' } }),
    prisma.order.count({ where: { businessId } }),
    prisma.order.count({ where: { businessId, status: 'pendiente' } }),
    prisma.order.aggregate({
      where: { businessId, status: { not: 'cancelado' } },
      _sum: { total: true },
    }),
    // Con inventario de materia prima, también cuenta lo que no alcanza a prepararse.
    listSellableProducts(businessId).then((list) => list.filter((p) => p.active && isSoldOut(p)).length),
    prisma.knowledgeEntry.count({ where: { businessId } }),
  ])

  return {
    conversationCount,
    openConversations,
    messageCount,
    appointmentCount,
    confirmedAppointments,
    orderCount,
    pendingOrders,
    revenueTotal: revenueAgg._sum.total ?? 0,
    soldOutProducts,
    knowledgeCount,
  }
}

// --- Base de conocimiento ---

export async function listKnowledge(businessId: string): Promise<KnowledgeEntry[]> {
  const rows = await prisma.knowledgeEntry.findMany({
    where: { businessId },
    orderBy: { updatedAt: 'desc' },
  })
  return rows.map(mapKnowledge)
}

export async function addKnowledgeEntry(
  input: Pick<KnowledgeEntry, 'businessId' | 'title' | 'content' | 'sourceUrl' | 'sourceType'>,
): Promise<KnowledgeEntry> {
  const row = await prisma.knowledgeEntry.create({ data: input })
  return mapKnowledge(row)
}

export async function refreshKnowledgeEntry(
  id: string,
  update: Pick<KnowledgeEntry, 'title' | 'content'>,
): Promise<KnowledgeEntry> {
  const row = await prisma.knowledgeEntry.update({
    where: { id },
    data: { ...update, updatedAt: new Date() },
  })
  return mapKnowledge(row)
}

export async function deleteKnowledgeEntry(id: string): Promise<void> {
  await prisma.knowledgeEntry.delete({ where: { id } }).catch(() => {})
}

// --- Dueño de un recurso ---
// La URL de estas rutas trae solo el id del recurso (no el del negocio), así
// que antes de autorizar hay que resolver de qué negocio es. Se hace con un
// SELECT liviano en vez de traer y mapear el objeto entero.

export async function getKnowledgeEntryBusinessId(id: string): Promise<string | null> {
  const row = await prisma.knowledgeEntry.findUnique({ where: { id }, select: { businessId: true } })
  return row?.businessId ?? null
}

export async function getServiceBusinessId(id: string): Promise<string | null> {
  const row = await prisma.service.findUnique({ where: { id }, select: { businessId: true } })
  return row?.businessId ?? null
}

export async function getAppointmentBusinessId(id: string): Promise<string | null> {
  const row = await prisma.appointment.findUnique({ where: { id }, select: { businessId: true } })
  return row?.businessId ?? null
}

export async function getProductBusinessId(id: string): Promise<string | null> {
  const row = await prisma.product.findUnique({ where: { id }, select: { businessId: true } })
  return row?.businessId ?? null
}

export async function getOrderBusinessId(id: string): Promise<string | null> {
  const row = await prisma.order.findUnique({ where: { id }, select: { businessId: true } })
  return row?.businessId ?? null
}

/** Lo que hace falta para calcular los primeros pasos del negocio (ver lib/onboarding.ts). */
export async function getSetupFacts(businessId: string): Promise<SetupFacts | null> {
  const b = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      templateId: true,
      description: true,
      goals: true,
      whatsappPhoneNumberId: true,
      instagramPageId: true,
      logo: { select: { businessId: true } },
      _count: { select: { knowledge: true, services: true, products: true, floors: true } },
    },
  })
  if (!b) return null
  const simulatorCount = await prisma.conversation.count({ where: { businessId, channel: 'simulador' } })
  return {
    templateId: b.templateId,
    description: b.description,
    goals: b.goals,
    knowledgeCount: b._count.knowledge,
    serviceCount: b._count.services,
    productCount: b._count.products,
    floorCount: b._count.floors,
    simulatorCount,
    whatsappConnected: Boolean(b.whatsappPhoneNumberId),
    instagramConnected: Boolean(b.instagramPageId),
    hasLogo: Boolean(b.logo),
  }
}
