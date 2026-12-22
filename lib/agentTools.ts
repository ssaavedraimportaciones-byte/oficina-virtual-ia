import type { LlmTool } from './llm'
import {
  addDays,
  buildLocal,
  assignProfessional,
  findProfessionalByName,
  findServiceByName,
  formatDateLabel,
  getAvailableSlots,
  getAvailableTeamSlots,
  isSlotFree,
} from './agenda'
import { alertLowStock, claimPayment, getSalesSettings, requestPayment } from './payments'
import { closedMessage, orderWindowAt } from './orderWindow'
import { checkOrder, formatPrice, isOrderable, isSoldOut, stockLabel } from './catalog'
import {
  describeTable,
  findTableByLabel,
  findTables,
  SUN_SIDES,
  suggestTimes,
  holdUntil,
  type SunSide,
  type TablePrefs,
} from './mesas'
import { getReservationSettings, listFloors, listReservations, reserveTable } from './mesasStore'
import { notifyHandoff } from './notifications'
import { autoAssign, isStage, normalizeSource, notifyAssignment, setSource, setStage, type Stage } from './ventas'
import {
  addAppointment,
  bookAppointmentAtomic,
  createOrder,
  listAppointments,
  listSellableProducts,
  listProfessionals,
  listServices,
  setAgentPaused,
  setConversationNotes,
} from './store'
import { businessNow } from './timezone'
import { recordIncident } from './incidents'
import { recordUnanswered } from './unanswered'
import {
  AgendaProError,
  createBooking as createAgendaProBooking,
  findSlots as findAgendaProSlots,
  getAgendaProConfig,
  listServices as listAgendaProServices,
  matchProvider as matchAgendaProProvider,
  matchService as matchAgendaProService,
  phoneFromHandle,
  slotsForDay as agendaProSlotsForDay,
} from './integrations/agendapro'
import type { Appointment, Business, Conversation, Professional } from './types'
import type { BookingDecision } from './store'

/**
 * Disponible en todas las conversaciones, tenga o no agenda o catálogo el
 * negocio: siempre puede aparecer alguien que necesita a una persona.
 */
export const HANDOFF_TOOL: LlmTool = {
  name: 'derivar_a_humano',
  description:
    'Pasa la conversación a una persona del equipo y te saca de la conversación: a partir de ahí no respondes más tú. Úsalo si el contacto pide hablar con una persona, está enojado, hace un reclamo o pide algo que no puedes resolver.',
  parameters: {
    type: 'object',
    properties: {
      motivo: {
        type: 'string',
        description:
          'En una frase, qué necesita el contacto y por qué lo derivas. Lo lee el equipo para retomar sin releer toda la charla.',
      },
      pregunta_sin_respuesta: {
        type: 'string',
        description:
          'Solo si derivas porque te falta un dato del negocio que no está en tu información: la pregunta, en general y sin datos personales del contacto ("¿Tienen estacionamiento?"). Si derivas por otro motivo, no lo mandes.',
      },
    },
    required: ['motivo'],
  },
}

/** Alimenta la bandeja «Lo que no supe responder» (lib/unanswered.ts). */
export const PREGUNTA_TOOL: LlmTool = {
  name: 'anotar_pregunta_sin_respuesta',
  description:
    'Anota una pregunta sobre el negocio que no puedes contestar porque el dato no está en tu información, para que el dueño la responda y la sepas la próxima vez. Úsalo cada vez que vayas a decir que lo confirmas o lo consultas con el equipo. No lo uses para casos particulares de este contacto (su pedido, su reclamo) ni si vas a derivar (ahí va en derivar_a_humano). No se lo menciones al contacto.',
  parameters: {
    type: 'object',
    properties: {
      pregunta: {
        type: 'string',
        description:
          'La pregunta, en general y en una frase, sin nombres, teléfonos ni datos personales o de salud del contacto ("¿Hacen despacho a Maipú?").',
      },
      contexto: {
        type: 'string',
        description: 'Opcional. En una frase, qué necesitaba saber y para qué. Sin datos personales.',
      },
    },
    required: ['pregunta'],
  },
}

/**
 * Deja anotado en el tablero de ventas en qué va el contacto y cómo llegó.
 * No le dice nada al cliente: es la libreta del negocio. Sin esto, el dueño
 * ve conversaciones sueltas y no sabe a quién le falta una respuesta.
 */
export const VENTA_TOOL: LlmTool = {
  name: 'anotar_en_tablero',
  description:
    'Anota en el tablero del negocio en qué va este contacto y, si lo dijo, cómo te conoció. Úsalo apenas quede claro qué necesita (etapa "calificado"), cuando ya le pasaste precio, hora o presupuesto y falta que decida ("cotizado"), o si dijo que no le interesa ("perdido"). No se lo menciones al cliente.',
  parameters: {
    type: 'object',
    properties: {
      etapa: {
        type: 'string',
        enum: ['calificado', 'cotizado', 'perdido'],
        description:
          'calificado = ya se sabe qué quiere. cotizado = le pasaste precio u hora y falta que decida. perdido = dijo que no.',
      },
      como_nos_conocio: {
        type: 'string',
        description:
          'Solo si el contacto lo dijo, con sus palabras ("por Instagram", "me recomendó mi prima", "pasé por fuera"). Si no lo dijo, no lo mandes: nunca lo inventes.',
      },
      resumen: {
        type: 'string',
        description: 'En una frase, qué necesita. Lo lee el equipo en el tablero.',
      },
    },
    required: ['etapa'],
  },
}

export const AGENDA_TOOLS: LlmTool[] = [
  {
    name: 'consultar_disponibilidad',
    description:
      'Devuelve los horarios libres para reservar un servicio. Úsalo SIEMPRE antes de ofrecerle horarios al cliente: nunca inventes disponibilidad.',
    parameters: {
      type: 'object',
      properties: {
        servicio: {
          type: 'string',
          description: 'Nombre del servicio que quiere el cliente, tal como te lo dijo.',
        },
        desde: {
          type: 'string',
          description: 'Fecha inicial en formato YYYY-MM-DD. Si no la sabes, usa la fecha de hoy.',
        },
        hora_desde: {
          type: 'string',
          description:
            'Opcional, HH:mm (24 horas). Devuelve solo horarios desde esa hora. Úsalo cuando el cliente pide un momento del día: "a la tarde" = 14:00, "a la noche" = 18:00.',
        },
        profesional: {
          type: 'string',
          description:
            'Opcional: nombre de la persona del equipo que el cliente pidió. Si no pidió a nadie, no lo pases.',
        },
      },
      required: ['servicio'],
    },
  },
  {
    name: 'agendar_turno',
    description:
      'Reserva una hora en la agenda del negocio. Úsalo solo cuando el cliente ya confirmó un horario concreto que salió de consultar_disponibilidad.',
    parameters: {
      type: 'object',
      properties: {
        servicio: { type: 'string', description: 'Nombre del servicio a reservar.' },
        fecha: { type: 'string', description: 'Fecha en formato YYYY-MM-DD.' },
        hora: { type: 'string', description: 'Hora en formato HH:mm (24 horas).' },
        nombre_cliente: {
          type: 'string',
          description: 'Nombre del cliente. Si no lo sabes, pregúntaselo antes de reservar.',
        },
        profesional: {
          type: 'string',
          description:
            'Opcional: nombre de la persona del equipo que el cliente pidió. Si no pidió a nadie, no lo pases y se asigna sola.',
        },
      },
      required: ['servicio', 'fecha', 'hora', 'nombre_cliente'],
    },
  },
]

export const PEDIDO_TOOLS: LlmTool[] = [
  {
    name: 'consultar_catalogo',
    description:
      'Devuelve los productos disponibles con su precio y su stock. Úsalo SIEMPRE antes de confirmar precios o disponibilidad: nunca inventes productos ni digas que hay stock sin consultarlo.',
    parameters: {
      type: 'object',
      properties: {
        busqueda: {
          type: 'string',
          description:
            'Opcional. Palabra para filtrar el catálogo. Si lo omites devuelve todo el catálogo.',
        },
      },
    },
  },
  {
    name: 'crear_pedido',
    description:
      'Registra un pedido y descuenta el stock. Úsalo solo cuando el cliente ya confirmó qué quiere llevar y en qué cantidad, y sabes su nombre.',
    parameters: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'Productos del pedido.',
          items: {
            type: 'object',
            properties: {
              producto: { type: 'string', description: 'Nombre del producto.' },
              cantidad: { type: 'number', description: 'Unidades. Entero mayor a cero.' },
            },
            required: ['producto', 'cantidad'],
          },
        },
        nombre_cliente: {
          type: 'string',
          description: 'Nombre del cliente. Si no lo sabes, pregúntaselo antes de registrar.',
        },
        nota: {
          type: 'string',
          description: 'Opcional: dirección de entrega, forma de pago o aclaraciones.',
        },
      },
      required: ['items', 'nombre_cliente'],
    },
  },
]

/** Solo si el negocio cobra antes de preparar (ver lib/payments.ts). */
export const PAGO_TOOL: LlmTool = {
  name: 'avisar_pago',
  description:
    'Úsala cuando el cliente dice que ya transfirió o pagó, o manda una imagen o comprobante mientras tiene un pedido esperando pago. Deja el pago para que el local lo revise. NO confirma el pago.',
  parameters: { type: 'object', properties: {} },
}

export const MESAS_TOOLS: LlmTool[] = [
  {
    name: 'consultar_mesas',
    description:
      'Devuelve las mesas libres para una fecha, hora y cantidad de personas, con su ubicación (piso, ventana, lado sol o sombra, sector). Úsalo SIEMPRE antes de ofrecer una mesa: nunca inventes mesas ni digas que hay lugar sin consultarlo.',
    parameters: {
      type: 'object',
      properties: {
        fecha: { type: 'string', description: 'Fecha en formato YYYY-MM-DD.' },
        hora: { type: 'string', description: 'Hora de llegada en formato HH:mm (24 horas).' },
        personas: { type: 'number', description: 'Cuántas personas van a la mesa.' },
        ventana: {
          type: 'boolean',
          description: 'Opcional. true si pide mesa junto a la ventana, false si pide lejos de la ventana. Omítelo si le da igual.',
        },
        lado: {
          type: 'string',
          enum: [...SUN_SIDES],
          description: 'Opcional. "sol" o "sombra", si el cliente lo pide.',
        },
        piso: { type: 'string', description: 'Opcional. Piso o salón que pide ("primer piso", "segundo piso").' },
        sector: { type: 'string', description: 'Opcional. Sector que pide ("terraza", "salón", "privado").' },
      },
      required: ['fecha', 'hora', 'personas'],
    },
  },
  {
    name: 'reservar_mesa',
    description:
      'Reserva una mesa. Úsalo solo cuando el cliente ya eligió una mesa que salió de consultar_mesas y sabes su nombre.',
    parameters: {
      type: 'object',
      properties: {
        mesa: { type: 'string', description: 'Nombre de la mesa tal como lo devolvió consultar_mesas.' },
        piso: { type: 'string', description: 'Piso de la mesa, si hay mesas con el mismo nombre en distintos pisos.' },
        fecha: { type: 'string', description: 'Fecha en formato YYYY-MM-DD.' },
        hora: { type: 'string', description: 'Hora de llegada en formato HH:mm (24 horas).' },
        personas: { type: 'number', description: 'Cuántas personas van.' },
        nombre_cliente: {
          type: 'string',
          description: 'Nombre a quien queda la reserva. Si no lo sabes, pregúntaselo antes.',
        },
        nota: { type: 'string', description: 'Opcional: cumpleaños, silla de bebé, alergias, etc.' },
        atiende: {
          type: 'string',
          description: 'Opcional: nombre de la persona del equipo que el cliente pidió que lo atienda.',
        },
      },
      required: ['mesa', 'fecha', 'hora', 'personas', 'nombre_cliente'],
    },
  },
]

export interface ToolContext {
  business: Business
  conversation: Conversation
  /**
   * Modo prueba (el simulador del panel): las herramientas validan igual que en real pero no escriben
   * nada (ni citas, ni pedidos, ni stock, ni avisos). Solo lo activa quien llama (la ruta del simulador),
   * no se deduce del canal: muchas conversaciones de ese canal se usan para operar de verdad.
   */
  simulation?: boolean
}

const isSimulation = (ctx: ToolContext) => ctx.simulation === true

/** Lo que se le devuelve al modelo en modo prueba: el mismo mensaje de éxito, sin guardar nada. */
const simulated = (message: string) =>
  `${message} (Es una prueba en el simulador: no se guardó nada real. Respóndele al cliente igual que si fuera de verdad.)`

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function teamNames(team: Professional[]): string {
  return team.map((p) => p.name).join(', ')
}

async function runConsultarDisponibilidad(
  ctx: ToolContext,
  input: { servicio?: string; desde?: string; hora_desde?: string; profesional?: string },
): Promise<string> {
  const agendaPro = await getAgendaProConfig(ctx.business.id)
  if (agendaPro) return consultarEnAgendaPro(agendaPro, input)
  const services = await listServices(ctx.business.id)
  if (services.length === 0) {
    return 'El negocio todavía no cargó servicios en la agenda, así que no puedo consultar disponibilidad. Dile al cliente que le confirmas el horario a la brevedad.'
  }

  const service = input.servicio ? findServiceByName(services, input.servicio) : null
  if (!service) {
    return `No encontré ese servicio. Los disponibles son: ${services.map((s) => s.name).join(', ')}. Pregúntale al cliente cuál quiere.`
  }

  const now = businessNow()
  const from = input.desde && DATE_RE.test(input.desde) && input.desde >= now.date ? input.desde : now.date
  const appointments = await listAppointments(ctx.business.id, { from: now.date })
  const team = await listProfessionals(ctx.business.id)

  if (team.length > 0) {
    const wanted = input.profesional?.trim() ? findProfessionalByName(team, input.profesional) : null
    if (input.profesional?.trim() && !wanted) {
      return `No hay nadie del equipo que se llame "${input.profesional}". El equipo es: ${teamNames(team)}. Pregúntale al cliente con quién prefiere.`
    }
    const fromTimeTeam = input.hora_desde && TIME_RE.test(input.hora_desde) ? input.hora_desde : null
    const teamSlots = getAvailableTeamSlots(
      ctx.business.hours,
      appointments,
      wanted ? [wanted] : team,
      service.durationMinutes,
      from,
      addDays(from, 14),
      fromTimeTeam ? 400 : 12,
      now,
    )
      .filter((slot) => !fromTimeTeam || slot.time >= fromTimeTeam)
      .slice(0, 12)

    if (teamSlots.length === 0) {
      return `No hay horarios libres para "${service.name}"${wanted ? ` con ${wanted.name}` : ''}${fromTimeTeam ? ` desde las ${fromTimeTeam}` : ''} en las próximas dos semanas.${wanted ? ' Puedes ofrecerle a otra persona del equipo.' : ''}`
    }
    const byDate = teamSlots.reduce<Record<string, string[]>>((acc, slot) => {
      acc[slot.date] = acc[slot.date] ?? []
      acc[slot.date].push(wanted ? slot.time : `${slot.time} (${slot.free.map((p) => p.name).join(' o ')})`)
      return acc
    }, {})
    const teamLines = Object.entries(byDate).map(
      ([date, times]) => `${formatDateLabel(date)} (${date}): ${times.join(', ')}`,
    )
    return `Horarios libres para "${service.name}"${wanted ? ` con ${wanted.name}` : ''} (dura ${service.durationMinutes} min, sale ${service.price}):\n${teamLines.join('\n')}`
  }

  // Sin este filtro el agente solo veía los primeros 12 horarios del día (todos
  // de mañana) y no podía ofrecerle nada a quien pide "a la tarde".
  const fromTime = input.hora_desde && TIME_RE.test(input.hora_desde) ? input.hora_desde : null
  const slots = getAvailableSlots(
    ctx.business.hours,
    appointments,
    service.durationMinutes,
    from,
    // Dos semanas alcanzan para ofrecer opciones sin abrumar.
    addDays(from, 14),
    fromTime ? 400 : 12,
    now,
  )
    .filter((slot) => !fromTime || slot.time >= fromTime)
    .slice(0, 12)

  if (slots.length === 0) {
    return `No hay horarios libres para "${service.name}"${fromTime ? ` desde las ${fromTime}` : ''} en las próximas dos semanas.`
  }

  const grouped = slots.reduce<Record<string, string[]>>((acc, slot) => {
    acc[slot.date] = acc[slot.date] ?? []
    acc[slot.date].push(slot.time)
    return acc
  }, {})

  const lines = Object.entries(grouped).map(
    ([date, times]) => `${formatDateLabel(date)} (${date}): ${times.join(', ')}`,
  )

  return `Horarios libres para "${service.name}" (dura ${service.durationMinutes} min, sale ${service.price}):\n${lines.join('\n')}`
}

async function runAgendarTurno(
  ctx: ToolContext,
  input: { servicio?: string; fecha?: string; hora?: string; nombre_cliente?: string; profesional?: string },
): Promise<string> {
  if (!input.servicio || !input.fecha || !input.hora || !input.nombre_cliente) {
    return 'Faltan datos para reservar: necesito servicio, fecha, hora y nombre del cliente.'
  }

  // Sin esto, un "3pm" o "15" termina en una hora que no se puede comparar
  // con la agenda y pasa como libre.
  if (!DATE_RE.test(input.fecha) || !TIME_RE.test(input.hora)) {
    return 'La fecha tiene que ir como YYYY-MM-DD y la hora como HH:mm (24 horas). Vuelve a intentarlo con ese formato.'
  }

  const agendaPro = await getAgendaProConfig(ctx.business.id)
  if (agendaPro) return agendarEnAgendaPro(ctx, agendaPro, input as Required<Pick<typeof input, 'servicio' | 'fecha' | 'hora' | 'nombre_cliente'>> & { profesional?: string })

  const services = await listServices(ctx.business.id)
  const service = findServiceByName(services, input.servicio)
  if (!service) {
    return `No encontré el servicio "${input.servicio}". Disponibles: ${services.map((s) => s.name).join(', ')}.`
  }

  const startsAt = buildLocal(input.fecha, input.hora)
  const team = await listProfessionals(ctx.business.id)
  const today = businessNow().date

  let wanted: Professional | null = null
  if (team.length > 0 && input.profesional?.trim()) {
    wanted = findProfessionalByName(team, input.profesional)
    if (!wanted) return `No hay nadie del equipo que se llame "${input.profesional}". El equipo es: ${teamNames(team)}.`
  }

  // Se revalida acá aunque el horario haya salido de consultar_disponibilidad: entre una cosa y la
  // otra otro cliente puede haber tomado la hora. Y se decide dentro del candado de la reserva
  // (bookAppointmentAtomic), con las citas leídas ahí mismo: dos pedidos a la vez ya no ven los dos "libre".
  const decide = (appointments: Appointment[]): BookingDecision => {
    const base = {
      businessId: ctx.business.id,
      conversationId: ctx.conversation.id,
      serviceId: service.id,
      serviceName: service.name,
      contactName: input.nombre_cliente!,
      contactHandle: ctx.conversation.contactHandle,
      startsAt,
      durationMinutes: service.durationMinutes,
    }
    if (team.length > 0) {
      const pick = assignProfessional(ctx.business.hours, appointments, team, startsAt, service.durationMinutes, businessNow(), wanted)
      if (!pick.ok) return { ok: false, reason: `No se pudo reservar: ${pick.reason} Ofrécele otro horario o a otra persona del equipo.` }
      return { ok: true, appointment: { ...base, professionalId: pick.professional.id, professionalName: pick.professional.name } }
    }
    const check = isSlotFree(ctx.business.hours, appointments, startsAt, service.durationMinutes, businessNow())
    if (!check.ok) return { ok: false, reason: `No se pudo reservar: ${check.reason} Ofrécele otro horario al cliente.` }
    return { ok: true, appointment: base }
  }

  const sim = isSimulation(ctx)
  const outcome = sim
    ? decideOnly(decide, await listAppointments(ctx.business.id, { from: today }))
    : await bookAppointmentAtomic(ctx.business.id, today, decide)
  if (!outcome.ok) return outcome.reason

  const who = outcome.appointment.professionalName
  const message = who
    ? `Hora agendada: ${service.name} con ${who} el ${formatDateLabel(input.fecha)} a las ${input.hora}, a nombre de ${input.nombre_cliente}. Confírmaselo al cliente, diciéndole quién lo atiende.`
    : `Hora agendada: ${service.name} el ${formatDateLabel(input.fecha)} a las ${input.hora}, a nombre de ${input.nombre_cliente}. Confírmaselo al cliente.`
  if (sim) return simulated(message)
  await markStage(ctx, 'ganado')
  return message
}

/** Corre la decisión de reserva sin guardar (modo prueba). */
function decideOnly(
  decide: (existing: Appointment[]) => BookingDecision,
  existing: Appointment[],
): { ok: true; appointment: { professionalName?: string | null } } | { ok: false; reason: string } {
  return decide(existing)
}

// --- Agenda en AgendaPro --------------------------------------------------------------
// Si el negocio enlazó AgendaPro, la agenda de verdad está allá: se consulta y se
// reserva en AgendaPro, y la hora también queda en el panel (recordatorios, calendario).

type AgendaProCfg = NonNullable<Awaited<ReturnType<typeof getAgendaProConfig>>>

async function consultarEnAgendaPro(
  cfg: AgendaProCfg,
  input: { servicio?: string; desde?: string; hora_desde?: string; profesional?: string },
): Promise<string> {
  try {
    const services = await listAgendaProServices(cfg)
    if (services.length === 0) return 'La agenda del negocio en AgendaPro no tiene servicios activos para este local. Dile al cliente que le confirmas el horario a la brevedad.'
    const service = input.servicio ? matchAgendaProService(services, input.servicio) : null
    if (!service) return `No encontré ese servicio. Los disponibles son: ${services.map((s) => s.name).join(', ')}. Pregúntale al cliente cuál quiere.`
    const now = businessNow()
    const from = input.desde && DATE_RE.test(input.desde) && input.desde >= now.date ? input.desde : now.date
    const fromTime = input.hora_desde && TIME_RE.test(input.hora_desde) ? input.hora_desde : null
    let slots = await findAgendaProSlots(cfg, service.id, from, { days: 14, max: 40, fromTime, nowDate: now.date, nowTime: now.time, addDays })
    let wanted: string | null = null
    if (input.profesional?.trim()) {
      wanted = matchAgendaProProvider(slots, input.profesional)
      if (!wanted) {
        const names = [...new Set(slots.map((x) => x.providerName))]
        return `No hay horarios con "${input.profesional}" en las próximas dos semanas.${names.length ? ` Sí hay con: ${names.join(', ')}.` : ''}`
      }
      slots = slots.filter((x) => x.providerName === wanted)
    }
    if (slots.length === 0) return `No hay horarios libres para "${service.name}"${fromTime ? ` desde las ${fromTime}` : ''} en las próximas dos semanas.`
    const byDate: Record<string, string[]> = {}
    for (const x of slots) {
      byDate[x.date] = byDate[x.date] ?? []
      const label = wanted ? x.time : `${x.time} (${x.providerName})`
      if (!byDate[x.date].includes(label) && Object.values(byDate).flat().length < 12) byDate[x.date].push(label)
    }
    const lines = Object.entries(byDate).filter(([, t]) => t.length).map(([d, t]) => `${formatDateLabel(d)} (${d}): ${t.join(', ')}`)
    const extra = [service.duration ? `dura ${service.duration} min` : '', service.price ? `sale $${Number(service.price).toLocaleString('es-CL')}` : ''].filter(Boolean).join(', ')
    return `Horarios libres para "${service.name}"${wanted ? ` con ${wanted}` : ''}${extra ? ` (${extra})` : ''}:\n${lines.join('\n')}`
  } catch (error) {
    if (error instanceof AgendaProError) return `No pude consultar la agenda (${error.message}). Dile al cliente que le confirmas el horario a la brevedad.`
    throw error
  }
}

async function agendarEnAgendaPro(
  ctx: ToolContext,
  cfg: AgendaProCfg,
  input: { servicio: string; fecha: string; hora: string; nombre_cliente: string; profesional?: string },
): Promise<string> {
  try {
    const services = await listAgendaProServices(cfg)
    const service = matchAgendaProService(services, input.servicio)
    if (!service) return `No encontré el servicio "${input.servicio}". Disponibles: ${services.map((s) => s.name).join(', ')}.`
    // Se revalida contra AgendaPro: entre la consulta y la reserva alguien pudo tomar la hora.
    const day = await agendaProSlotsForDay(cfg, service.id, input.fecha)
    let options = day.filter((x) => x.time === input.hora)
    if (input.profesional?.trim()) {
      const wanted = matchAgendaProProvider(options, input.profesional)
      options = wanted ? options.filter((x) => x.providerName === wanted) : []
    }
    const pick = options[0]
    if (!pick) return `No se pudo reservar: ese horario ya no está libre${input.profesional ? ` con ${input.profesional}` : ''}. Ofrécele otro horario al cliente.`
    if (isSimulation(ctx)) {
      return simulated(
        `Hora agendada en la agenda del negocio: ${service.name} con ${pick.providerName} el ${formatDateLabel(input.fecha)} a las ${input.hora}, a nombre de ${input.nombre_cliente}. Confírmaselo al cliente, diciéndole quién lo atiende.`,
      )
    }
    await createAgendaProBooking(cfg, {
      serviceId: service.id,
      providerId: pick.providerId,
      date: input.fecha,
      time: input.hora,
      clientName: input.nombre_cliente,
      phone: ctx.conversation.channel === 'whatsapp' ? phoneFromHandle(ctx.conversation.contactHandle) : undefined,
      reference: `zv-${ctx.conversation.id}-${input.fecha}-${input.hora.replace(':', '')}`,
    })
    // La reserva en AgendaPro ya existe: si el espejo en el panel falla, se reintenta y, si sigue
    // fallando, se deja constancia para conciliarlo a mano. Nunca se le dice al modelo que falló
    // (el cliente sí tiene su hora) ni se lo deja reservar de nuevo.
    const local = {
      businessId: ctx.business.id,
      conversationId: ctx.conversation.id,
      serviceId: null,
      serviceName: service.name,
      professionalName: pick.providerName,
      contactName: input.nombre_cliente,
      contactHandle: ctx.conversation.contactHandle,
      startsAt: buildLocal(input.fecha, input.hora),
      durationMinutes: service.duration ?? 30,
    }
    let saved = false
    let lastError: unknown = null
    for (let attempt = 0; attempt < 3 && !saved; attempt += 1) {
      try {
        await addAppointment(local)
        saved = true
      } catch (error) {
        lastError = error
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)))
      }
    }
    if (!saved) {
      console.error('[agendar_turno] reservada en AgendaPro pero no se pudo guardar en el panel:', lastError)
      await recordIncident({
        source: 'whatsapp',
        severity: 'alta',
        code: 'cita_por_conciliar',
        message: `Cita reservada en AgendaPro sin espejo en el panel: ${service.name} ${input.fecha} ${input.hora} con ${pick.providerName}.`,
        businessId: ctx.business.id,
      })
    }
    await markStage(ctx, 'ganado')
    return `Hora agendada en la agenda del negocio: ${service.name} con ${pick.providerName} el ${formatDateLabel(input.fecha)} a las ${input.hora}, a nombre de ${input.nombre_cliente}. Confírmaselo al cliente, diciéndole quién lo atiende.`
  } catch (error) {
    if (error instanceof AgendaProError) return `No se pudo reservar (${error.message}). Dile al cliente que le confirmas la hora a la brevedad.`
    throw error
  }
}

async function runConsultarCatalogo(
  ctx: ToolContext,
  input: { busqueda?: string },
): Promise<string> {
  const products = (await listSellableProducts(ctx.business.id)).filter((p) => p.active)
  if (products.length === 0) {
    return 'El negocio todavía no cargó su catálogo, así que no puedo confirmar productos ni precios. Tómale el pedido y dile que se lo confirmas a la brevedad.'
  }

  const term = input.busqueda?.trim().toLowerCase()
  const matches = term
    ? products.filter((p) => p.name.toLowerCase().includes(term))
    : products

  if (matches.length === 0) {
    const available = products.filter(isOrderable).map((p) => p.name)
    return `No hay ningún producto que coincida con "${input.busqueda}". Disponibles: ${available.join(', ') || 'ninguno por ahora'}.`
  }

  const lines = matches.map(
    (p) => `- ${p.name}: ${formatPrice(p.price)} — ${stockLabel(p)}`,
  )
  const soldOut = matches.filter(isSoldOut)

  const warning = soldOut.length
    ? `\n\nOJO: ${soldOut.map((p) => p.name).join(', ')} ${soldOut.length === 1 ? 'está agotado' : 'están agotados'}. No los ofrezcas ni los agregues a un pedido; si el cliente los pide, avísale y ofrécele una alternativa.`
    : ''

  return `Catálogo:\n${lines.join('\n')}${warning}`
}

async function runCrearPedido(
  ctx: ToolContext,
  input: { items?: { producto: string; cantidad: number }[]; nombre_cliente?: string; nota?: string },
): Promise<string> {
  if (!input.nombre_cliente) {
    return 'Falta el nombre del cliente. Pregúntaselo antes de registrar el pedido.'
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    return 'Falta el detalle del pedido: qué productos y en qué cantidad.'
  }

  // Se valida acá y no solo en el prompt: fuera de la ventana el pedido no entra.
  const now = businessNow()
  const orderWin = orderWindowAt(ctx.business.hours, await getSalesSettings(ctx.business.id), now)
  if (orderWin.state === 'closed') return closedMessage(orderWin, now)
  const preorderNote = orderWin.state === 'preorder' ? `Pedido anticipado: se prepara desde las ${orderWin.prepareAt}.` : ''

  if (isSimulation(ctx)) {
    // Se valida contra el catálogo real (productos, agotados, stock) pero no se crea el pedido ni se descuenta nada.
    const products = (await listSellableProducts(ctx.business.id)).filter((p) => p.active)
    const check = checkOrder(products, input.items)
    if (!check.ok) return `No se pudo registrar el pedido: ${check.reason}`
    const lines = check.items.map((i) => `${i.quantity}x ${i.product.name} (${formatPrice(i.product.price * i.quantity)})`).join(', ')
    return simulated(`Pedido registrado a nombre de ${input.nombre_cliente}: ${lines}. Total ${formatPrice(check.total)}. Confírmaselo al cliente con el total.`)
  }

  const result = await createOrder({
    businessId: ctx.business.id,
    conversationId: ctx.conversation.id,
    contactName: input.nombre_cliente,
    contactHandle: ctx.conversation.contactHandle,
    requested: input.items,
    note: [preorderNote, input.nota?.trim() ?? ''].filter(Boolean).join(' '),
  })

  if (!result.ok) {
    return `No se pudo registrar el pedido: ${result.reason}`
  }
  await markStage(ctx, 'ganado')

  const detail = result.order.items
    .map((i) => `${i.quantity}x ${i.name} (${formatPrice(i.unitPrice * i.quantity)})`)
    .join(', ')

  const summary = `Pedido registrado a nombre de ${result.order.contactName}: ${detail}. Total ${formatPrice(result.order.total)}.${
    orderWin.state === 'preorder'
      ? ` El local todavía no abre: dile al cliente que su pedido quedó anotado y que se empieza a preparar a las ${orderWin.prepareAt}.`
      : ''
  }`

  // Best-effort: que falle el aviso de stock no puede dejar al cliente sin respuesta.
  await alertLowStock(
    ctx.business.id,
    ctx.business.config.businessName,
    result.order.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    result.order.id,
  ).catch((error) => console.error('[crear_pedido] aviso de stock:', error))

  const payment = await requestPayment(result.order, ctx.business.config.businessName)
  if (payment) return `${summary}\n\n${payment}`
  return `${summary} Confírmaselo al cliente con el total.`
}

async function runAvisarPago(ctx: ToolContext): Promise<string> {
  if (isSimulation(ctx)) {
    return simulated('Listo: el local va a revisar la transferencia. Dile al cliente, con amabilidad, que apenas el local la vea su pedido entra a cocina y le avisas por aquí. No digas que el pago ya está confirmado.')
  }
  const result = await claimPayment(ctx.business.id, ctx.conversation.id)
  if (!result.ok) return `${result.reason} Pregúntale con amabilidad a qué pedido se refiere.`
  if (result.order.paymentStatus === 'pagado') {
    return 'Ese pedido ya figura pagado y está en cocina. Confírmaselo al cliente.'
  }
  return 'Listo: el local va a revisar la transferencia. Dile al cliente, con amabilidad, que apenas el local la vea su pedido entra a cocina y le avisas por aquí. No digas que el pago ya está confirmado.'
}

/** Mueve la etapa sin ruido: que falle el tablero nunca puede cortarle la respuesta al cliente. */
async function markStage(ctx: ToolContext, stage: Stage): Promise<void> {
  // Una venta de prueba no debe contar como "ganada" en el tablero.
  if (isSimulation(ctx)) return
  await setStage(ctx.business.id, ctx.conversation.id, stage, true).catch((error) => {
    console.error('[tablero] no se pudo mover la etapa:', error)
  })
}

async function runAnotarEnTablero(
  ctx: ToolContext,
  input: { etapa?: string; como_nos_conocio?: string; resumen?: string },
): Promise<string> {
  const etapa = input.etapa
  if (!isStage(etapa) || etapa === 'nuevo' || etapa === 'ganado') {
    return 'La etapa tiene que ser "calificado", "cotizado" o "perdido".'
  }
  await markStage(ctx, etapa)

  if (input.como_nos_conocio?.trim()) {
    const source = normalizeSource(input.como_nos_conocio)
    if (source) {
      await setSource(ctx.business.id, ctx.conversation.id, source).catch((error) => {
        console.error('[tablero] no se pudo guardar el canal:', error)
      })
    }
  }
  if (input.resumen?.trim()) {
    await setConversationNotes(ctx.conversation.id, input.resumen.trim()).catch((error) => {
      console.error('[tablero] no se pudo guardar el resumen:', error)
    })
  }
  return 'Anotado en el tablero. Sigue la conversación con normalidad: no le menciones esto al cliente.'
}

/** Best-effort: que falle la anotación no puede dejar al cliente sin respuesta. */
async function noteUnanswered(ctx: ToolContext, question: unknown, context?: unknown): Promise<void> {
  if (isSimulation(ctx) || typeof question !== 'string') return
  await recordUnanswered({
    businessId: ctx.business.id,
    conversationId: ctx.conversation.id,
    question,
    context: typeof context === 'string' ? context : '',
  }).catch((error) => {
    console.error('[preguntas] no se pudo anotar la pregunta:', error)
  })
}

async function runAnotarPregunta(ctx: ToolContext, input: { pregunta?: string; contexto?: string }): Promise<string> {
  await noteUnanswered(ctx, input.pregunta, input.contexto)
  return 'Anotado. Dile al contacto que lo confirmas con el equipo y sigue la conversación, sin mencionar esta nota ni prometer plazos.'
}

async function runDerivarAHumano(
  ctx: ToolContext,
  input: { motivo?: string; pregunta_sin_respuesta?: string },
): Promise<string> {
  const reason = input.motivo?.trim() || 'El contacto necesita hablar con una persona.'
  const conversation = await setAgentPaused(ctx.conversation.id, true, reason)
  // En el simulador solo se pausa la conversación de prueba: sin asignar vendedor ni mandar avisos reales.
  if (isSimulation(ctx)) {
    return simulated('Listo: la conversación quedó derivada al equipo y ya les avisamos. Dile al contacto, en una frase, que una persona le va a responder por acá. No hagas nada más en esta conversación.')
  }
  await noteUnanswered(ctx, input.pregunta_sin_respuesta, reason)
  // Si el negocio cargó vendedores, la conversación queda con dueño y se le avisa:
  // sin esto, "ya te responde alguien" depende de que alguien mire el panel.
  const seller = await autoAssign(ctx.business.id, ctx.conversation.id).catch(() => null)
  if (seller) {
    await notifyAssignment(ctx.business, seller, conversation.contactName, conversation.id, reason).catch((error) => {
      console.error('[derivar_a_humano] no se pudo avisar al vendedor:', error)
    })
  }
  // Best-effort: que falle el mail no puede dejar al cliente sin la respuesta
  // de "ya te atiende alguien".
  await notifyHandoff(ctx.business, conversation, reason).catch((error) => {
    console.error('[derivar_a_humano] no se pudo avisar al equipo:', error)
  })
  return 'Listo: la conversación quedó derivada al equipo y ya les avisamos. Dile al contacto, en una frase, que una persona le va a responder por acá. No hagas nada más en esta conversación.'
}

function parsePrefs(input: { ventana?: unknown; lado?: unknown; piso?: unknown; sector?: unknown }): TablePrefs {
  const prefs: TablePrefs = {}
  if (typeof input.ventana === 'boolean') prefs.ventana = input.ventana
  if (typeof input.lado === 'string' && (SUN_SIDES as readonly string[]).includes(input.lado)) {
    prefs.lado = input.lado as SunSide
  }
  if (typeof input.piso === 'string' && input.piso.trim()) prefs.piso = input.piso
  if (typeof input.sector === 'string' && input.sector.trim()) prefs.sector = input.sector
  return prefs
}

function parsePartySize(value: unknown): number | null {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 && n <= 100 ? n : null
}

async function runConsultarMesas(
  ctx: ToolContext,
  input: { fecha?: string; hora?: string; personas?: unknown; ventana?: unknown; lado?: unknown; piso?: unknown; sector?: unknown },
): Promise<string> {
  if (!input.fecha || !input.hora || !DATE_RE.test(input.fecha) || !TIME_RE.test(input.hora)) {
    return 'Necesito la fecha como YYYY-MM-DD y la hora como HH:mm (24 horas). Si el cliente no te dijo cuándo, pregúntaselo.'
  }
  const partySize = parsePartySize(input.personas)
  if (!partySize) return 'Falta cuántas personas van. Pregúntaselo al cliente.'

  const now = businessNow()
  const [floors, reservations, { durationMinutes }] = await Promise.all([
    listFloors(ctx.business.id),
    listReservations(ctx.business.id, now.date),
    getReservationSettings(ctx.business.id),
  ])
  const search = { date: input.fecha, time: input.hora, partySize, durationMinutes, prefs: parsePrefs(input) }
  const result = findTables(floors, reservations, ctx.business.hours, search, now)
  if (!result.ok) return `No se puede reservar: ${result.reason}`

  const when = `el ${formatDateLabel(input.fecha)} a las ${input.hora} para ${partySize}`
  const list = (options: typeof result.matches) =>
    options.slice(0, 6).map((o) => `- ${describeTable(o)}`).join('\n')

  if (result.matches.length > 0) {
    return `Mesas libres ${when} (la mesa queda reservada ${durationMinutes} min):\n${list(result.matches)}\nOfrécele una o dos, contándole dónde quedan.`
  }

  const times = suggestTimes(floors, reservations, ctx.business.hours, search, now)
  const otherTimes = times.length
    ? `\nCon lo que pidió hay mesa a estas otras horas: ${times.join(', ')}.`
    : ''
  if (result.others.length > 0) {
    return `No hay ninguna mesa libre ${when} con lo que pidió. Libres a esa hora, pero sin todas sus preferencias:\n${list(result.others)}${otherTimes}\nCuéntale qué hay y que elija.`
  }
  return `No queda ninguna mesa libre ${when}.${otherTimes || ' Ofrécele otro día.'}`
}

async function runReservarMesa(
  ctx: ToolContext,
  input: { mesa?: string; piso?: string; fecha?: string; hora?: string; personas?: unknown; nombre_cliente?: string; nota?: string; atiende?: string },
): Promise<string> {
  if (!input.mesa || !input.nombre_cliente) {
    return 'Faltan datos para reservar: necesito la mesa y el nombre del cliente.'
  }
  if (!input.fecha || !input.hora || !DATE_RE.test(input.fecha) || !TIME_RE.test(input.hora)) {
    return 'La fecha tiene que ir como YYYY-MM-DD y la hora como HH:mm (24 horas).'
  }
  const partySize = parsePartySize(input.personas)
  if (!partySize) return 'Falta cuántas personas van.'

  const floors = await listFloors(ctx.business.id)
  const option = findTableByLabel(floors, input.mesa, input.piso)
  if (option === 'ambigua') return `Hay más de una "${input.mesa}": dime en qué piso.`
  if (!option) return `No encontré la mesa "${input.mesa}". Usa consultar_mesas para ver cuáles hay libres.`

  let attendant: string | null = null
  if (input.atiende?.trim()) {
    const team = await listProfessionals(ctx.business.id)
    const wanted = findProfessionalByName(team, input.atiende)
    if (!wanted) {
      return team.length > 0
        ? `No hay nadie del equipo que se llame "${input.atiende}". El equipo es: ${teamNames(team)}.`
        : 'Este negocio no tiene equipo cargado, así que no se puede elegir quién atiende. Reserva sin esa preferencia.'
    }
    attendant = wanted.name
  }

  const settings = await getReservationSettings(ctx.business.id)
  if (isSimulation(ctx)) {
    return simulated(`Mesa reservada: ${describeTable(option)}, el ${formatDateLabel(input.fecha)} a las ${input.hora}, para ${partySize}, a nombre de ${input.nombre_cliente}${attendant ? `, lo atiende ${attendant}` : ''}. Confírmaselo al cliente.`)
  }
  const result = await reserveTable({
    businessId: ctx.business.id,
    hours: ctx.business.hours,
    option,
    date: input.fecha,
    time: input.hora,
    partySize,
    durationMinutes: settings.durationMinutes,
    contactName: input.nombre_cliente,
    contactHandle: ctx.conversation.contactHandle,
    conversationId: ctx.conversation.id,
    note: input.nota,
    attendantName: attendant,
    enforceHours: true,
    now: businessNow(),
  })
  if (!result.ok) return `No se pudo reservar: ${result.reason} Consulta de nuevo con consultar_mesas y ofrécele otra.`
  await markStage(ctx, 'ganado')

  return `Mesa reservada: ${describeTable(option)}, el ${formatDateLabel(input.fecha)} a las ${input.hora}, para ${partySize}, a nombre de ${input.nombre_cliente}${attendant ? `, lo atiende ${attendant}` : ''}. Confírmaselo al cliente y avísale, con amabilidad, que la mesa se le guarda hasta ${settings.graceMinutes} minutos después de la hora (hasta las ${holdUntil(input.hora, settings.graceMinutes)}): si no llega, se libera para otros clientes.`
}

export async function runAgentTool(
  ctx: ToolContext,
  name: string,
  input: Record<string, unknown>,
): Promise<string> {
  try {
    if (name === 'consultar_disponibilidad') {
      return await runConsultarDisponibilidad(
        ctx,
        input as { servicio?: string; desde?: string; hora_desde?: string; profesional?: string },
      )
    }
    if (name === 'agendar_turno') {
      return await runAgendarTurno(ctx, input as Parameters<typeof runAgendarTurno>[1])
    }
    if (name === 'consultar_catalogo') {
      return await runConsultarCatalogo(ctx, input as { busqueda?: string })
    }
    if (name === 'crear_pedido') {
      return await runCrearPedido(ctx, input as Parameters<typeof runCrearPedido>[1])
    }
    if (name === 'avisar_pago') {
      return await runAvisarPago(ctx)
    }
    if (name === 'consultar_mesas') {
      return await runConsultarMesas(ctx, input)
    }
    if (name === 'reservar_mesa') {
      return await runReservarMesa(ctx, input)
    }
    if (name === 'anotar_en_tablero') {
      return await runAnotarEnTablero(ctx, input as { etapa?: string; como_nos_conocio?: string; resumen?: string })
    }
    if (name === 'derivar_a_humano') {
      return await runDerivarAHumano(ctx, input as { motivo?: string; pregunta_sin_respuesta?: string })
    }
    if (name === 'anotar_pregunta_sin_respuesta') {
      return await runAnotarPregunta(ctx, input as { pregunta?: string; contexto?: string })
    }
    return `Herramienta desconocida: ${name}`
  } catch (error) {
    return `Error ejecutando ${name}: ${error instanceof Error ? error.message : 'desconocido'}`
  }
}
