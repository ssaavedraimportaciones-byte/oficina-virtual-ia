import { META_FREE_REPLIES_PER_NUMBER, META_REPLY_CLP, PLAN_MONTHLY_CLP, SETUP_FEE_BY_PLAN } from '@/lib/plans'

/** Lo que Meta cobraría por 1.500 respuestas en un mes en un solo número (redondeado a la centena). */
const META_EXAMPLE_1500 = Math.round(((1500 - META_FREE_REPLIES_PER_NUMBER) * META_REPLY_CLP) / 100) * 100
export type Who = 'contact' | 'agent' | 'human'

export interface Message {
  id: string
  who: Who
  text: string
  /** Capítulo (0-4) en el que aparece. */
  chapter: number
}

export interface Chapter {
  id: string
  /** Hora del reloj al empezar el capítulo, en minutos desde las 00:00 del día anterior. */
  minutes: number
  time: string
  kicker: string
  title: string
  body: string
  /** Palabra que se lee en vertical al costado. */
  vertical: string
  shot?: {
    src: string
    alt: string
    caption: string
    width: number
    height: number
    /** Recuadro que marca lo importante de la captura, en % de la imagen. */
    ring: { left: number; top: number; width: number; height: number }
    /** En celular: acercamiento (zoom ×, desde x%/y% de la imagen, en un marco ancho/alto = ratio). */
    mobile?: ShotZoom
  }
}

export type ShotZoom = { zoom: number; x: number; y: number; ratio: number }

// Los mensajes siguen la conversación de demostración que quedó guardada en el
// panel (negocio ficticio «Uñas Bella»), contada como pasa de verdad: de noche,
// con el local cerrado, el cliente pide hora para mañana.
export const MESSAGES: Message[] = [
  { id: 'm01', who: 'contact', chapter: 0, text: 'Hola!' },
  {
    id: 'm02',
    who: 'agent',
    chapter: 0,
    text: '¡Hola! Soy Bella, de Uñas Bella 💅 ¿En qué te puedo ayudar? Puedo darte precios, agendarte una hora o tomar un pedido de esmaltes.',
  },
  { id: 'm03', who: 'contact', chapter: 0, text: 'Hola! ¿tienes hora mañana en la tarde para semipermanente?' },
  {
    id: 'm04',
    who: 'agent',
    chapter: 0,
    text: '¡Hola! Sí 💅 Mañana martes en la tarde tengo:\n• 14:00\n• 14:30\n• 15:00\n¿Cuál te acomoda? Dime tu nombre y te la dejo agendada.',
  },
  { id: 'm05', who: 'contact', chapter: 1, text: 'Las 15:00 porfa. Soy Ana' },
  { id: 'm06', who: 'agent', chapter: 1, text: '¡Listo Ana! Mañana a las 15:00 te esperamos para tu semipermanente 🎉' },
  { id: 'm07', who: 'contact', chapter: 2, text: 'Quiero comprar esmaltes' },
  {
    id: 'm08',
    who: 'agent',
    chapter: 2,
    text: 'Tengo esto 💅\n• Esmalte semipermanente: $4.500 — 12 en stock\n¿Cuántos quieres? Dime tu nombre y te lo registro.',
  },
  { id: 'm09', who: 'contact', chapter: 2, text: 'Me llevo dos esmaltes' },
  {
    id: 'm10',
    who: 'agent',
    chapter: 2,
    text: 'Anotado tu pedido 🛍️ A nombre de Ana: 2x Esmalte semipermanente ($9.000). Total $9.000. Te avisamos cuando esté listo.',
  },
  { id: 'm11', who: 'contact', chapter: 3, text: 'La última vez me cobraron de más y nadie me respondió, quiero hablar con alguien' },
  {
    id: 'm12',
    who: 'agent',
    chapter: 3,
    text: 'Lamento mucho lo que pasó, Ana. Le pasé tu caso al equipo y una persona te va a responder por aquí enseguida.',
  },
  { id: 'm13', who: 'human', chapter: 4, text: 'Hola Ana, soy Caro del local. Ya revisé el cobro y te lo devolvemos hoy.' },
]

export const HANDOFF_REASON = 'Reclamo: le cobraron de más la última vez y pide hablar con una persona.'

export const CHAPTERS: Chapter[] = [
  {
    id: 'llega',
    minutes: 23 * 60 + 47,
    time: '23:47',
    kicker: 'Tu local ya cerró',
    title: 'Cerraste hace rato. Ana quiere una hora.',
    body: 'Sin agente, su mensaje espera hasta mañana… y Ana agenda con otro. Con ZeroVisto le responden enseguida.',
    vertical: 'Llega',
  },
  {
    id: 'agenda',
    minutes: 23 * 60 + 52,
    time: '23:52',
    kicker: 'Mientras duermes',
    title: 'Ana ya tiene hora para mañana.',
    body: 'Y tú no moviste un dedo: el agente revisó tu agenda real, le ofreció solo horas libres y se la dejó anotada. Ningún cliente se pierde por estar cerrado u ocupado.',
    vertical: 'Agenda',
    shot: {
      src: '/landing/agenda-recorte.webp',
      alt: 'Panel de Agenda de ZeroVisto con una hora reservada: Ana, semipermanente, martes 6/10/2026 a las 15:00, 60 minutos.',
      caption: 'Así queda en tu agenda',
      width: 1100,
      height: 506,
      ring: { left: 2.2, top: 66.5, width: 91.8, height: 23.5 },
    },
  },
  {
    id: 'venta',
    minutes: 24 * 60 + 6,
    time: '00:06',
    kicker: 'Una venta a medianoche',
    title: 'A medianoche, Ana te compra dos esmaltes.',
    body: 'El agente le da el precio, anota el pedido y descuenta el stock. Ventas que antes se iban con la competencia.',
    vertical: 'Vende',
    shot: {
      src: '/landing/pedidos-recorte.webp',
      alt: 'Panel de Catálogo y pedidos: esmalte semipermanente a $4.500 con stock 10 y el pedido de Ana, 2 unidades, total $9.000.',
      caption: 'Así queda en tus pedidos',
      width: 1100,
      height: 740,
      ring: { left: 1.4, top: 62, width: 96.4, height: 30 },
    },
  },
  {
    id: 'persona',
    minutes: 26 * 60 + 31,
    time: '02:31',
    kicker: 'Una clienta molesta',
    title: 'Ana reclama. El agente la calma y te avisa.',
    body: 'No discute ni inventa: le dice que una persona la va a atender, se hace a un lado y te avisa en el panel con el motivo.',
    vertical: 'Avisa',
  },
  {
    id: 'amanece',
    minutes: 32 * 60 + 5,
    time: '08:05',
    kicker: 'Buenos días',
    title: 'Despiertas con todo resuelto.',
    body: 'Una hora agendada y una venta hecha mientras dormías: tu agente trabajó toda la noche, como lo hace 24/7. Solo te queda contestar el reclamo.',
    vertical: 'Amanece',
    shot: {
      src: '/landing/conversacion.webp',
      alt: 'Conversación de Ana en el panel: agente pausado con la etiqueta «Atiende una persona», el motivo de la derivación, la respuesta de Caro y la ficha del cliente.',
      caption: 'Caro responde desde el panel',
      width: 1600,
      height: 1000,
      ring: { left: 16.6, top: 8, width: 63.6, height: 3.8 },
      // En celular la captura entera no se lee: se muestra un acercamiento al chat
      mobile: { zoom: 1.85, x: 25, y: 4, ratio: 1.2 },
    },
  },
]

/** El resumen del panel, que se ve al final de la noche. */
export const SUMMARY_SHOT: { src: string; alt: string; caption: string; width: number; height: number; ring: { left: number; top: number; width: number; height: number }; mobile?: ShotZoom } = {
  src: '/landing/resumen.webp',
  alt: 'Resumen del panel: 1 conversación, 13 mensajes, 6 de 1.500 respuestas del agente este mes en plan Básico, 1 hora agendada y 1 pedido por $9.000.',
  caption: 'Tu resumen de la mañana',
  width: 1600,
  height: 1000,
  ring: { left: 18.8, top: 32.5, width: 19.1, height: 12.6 },
  mobile: { zoom: 2.4, x: 16, y: 15, ratio: 1.35 },
}

export type Place = 'ana' | 'shop' | 'owner'

export interface Flight {
  id: string
  from: Place
  to: Place
  kind: Who | 'mail'
  /** Quién firma la burbuja. */
  label: string
  text: string
}

const msg = (id: string) => MESSAGES.find((m) => m.id === id)!.text

/** Los mensajes que viajan entre las ventanas de la cuadra, en orden. */
export const FLIGHTS: Flight[] = [
  { id: 'f1', from: 'ana', to: 'shop', kind: 'contact', label: 'Ana · tu clienta', text: msg('m03') },
  { id: 'f2', from: 'shop', to: 'ana', kind: 'agent', label: 'ZeroVisto responde por Uñas Bella', text: msg('m04') },
  { id: 'f3', from: 'ana', to: 'shop', kind: 'contact', label: 'Ana · tu clienta', text: msg('m05') },
  { id: 'f4', from: 'shop', to: 'ana', kind: 'agent', label: 'ZeroVisto responde por Uñas Bella', text: msg('m06') },
  { id: 'f5', from: 'ana', to: 'shop', kind: 'contact', label: 'Ana · tu clienta', text: msg('m09') },
  { id: 'f6', from: 'shop', to: 'ana', kind: 'agent', label: 'ZeroVisto responde por Uñas Bella', text: msg('m10') },
  { id: 'f7', from: 'ana', to: 'shop', kind: 'contact', label: 'Ana · tu clienta', text: msg('m11') },
  { id: 'f8', from: 'shop', to: 'ana', kind: 'agent', label: 'ZeroVisto responde por Uñas Bella', text: msg('m12') },
  { id: 'f9', from: 'shop', to: 'owner', kind: 'mail', label: 'Aviso para Caro', text: '' },
  { id: 'f10', from: 'owner', to: 'ana', kind: 'human', label: 'Caro, la dueña · desde el panel', text: msg('m13') },
]

export const DEMO_NOTE = 'Capturas del panel con datos de demostración · negocio ficticio «Uñas Bella»'

export const HANDOFF_SUBJECT = 'Ana necesita que le responda una persona — Uñas Bella'

export interface StreetShop {
  /** id de la plantilla de rubro (lib/industries.ts) */
  id: string
  emoji: string
  label: string
  /** Qué hace el agente en ese rubro, en corto (resumen de la plantilla). */
  does: string
  sign: { text: string; sub?: string; kind: 'lightbox' | 'neon' | 'painted' | 'channel'; bg: string; fg: string; font?: 'sans' | 'serif' | 'script' }
  facade: string
  /** Color de la luz interior y del haz en la vista aérea. */
  glow: string
  floors: number
}

/** La calle de los rubros: un local por plantilla, en el orden en que pasa la cámara. */
export const STREET: StreetShop[] = [
  {
    id: 'odontologia',
    emoji: '🦷',
    label: 'Odontología',
    does: 'Entiende qué necesita el paciente, distingue una urgencia y agenda la hora.',
    sign: { text: 'DENTAL', sub: 'odontología', kind: 'lightbox', bg: '#f4f8fb', fg: '#1f6f8b' },
    facade: '#d9d4c8',
    glow: '#bfe8ff',
    floors: 2,
  },
  {
    id: 'taller',
    emoji: '🔧',
    label: 'Taller mecánico',
    does: 'Pregunta marca, modelo y año, da una idea de precio y coordina el día.',
    sign: { text: 'TALLER', sub: 'mecánica y frenos', kind: 'painted', bg: '#e2b03a', fg: '#1b1b1b' },
    facade: '#8f8a80',
    glow: '#ffb15c',
    floors: 1,
  },
  {
    id: 'peluqueria',
    emoji: '💈',
    label: 'Peluquería y barbería',
    does: 'Pregunta el servicio y con quién lo quiere, da el precio y agenda.',
    sign: { text: 'Barbería', kind: 'neon', bg: '#111', fg: '#ff5d73', font: 'script' },
    facade: '#3f4a56',
    glow: '#ffd2a8',
    floors: 3,
  },
  {
    id: 'inmobiliaria',
    emoji: '🏠',
    label: 'Inmobiliaria',
    does: 'Califica si busca comprar o arrendar, zona y presupuesto, y coordina la visita.',
    sign: { text: 'PROPIEDADES', sub: 'venta y arriendo', kind: 'lightbox', bg: '#1f2a44', fg: '#f2f2f2' },
    facade: '#b9b2a5',
    glow: '#fff2dc',
    floors: 2,
  },
  {
    id: 'gastronomia',
    emoji: '🍽️',
    label: 'Gastronomía',
    does: 'Responde carta y horarios, y reserva la mesa: cuántos, a qué hora y si la quieren junto a la ventana.',
    sign: { text: 'La Picada', sub: 'almuerzos · once', kind: 'neon', bg: '#111', fg: '#ffb347', font: 'script' },
    facade: '#9c5b45',
    glow: '#ffc27a',
    floors: 1,
  },
  {
    id: 'gimnasio',
    emoji: '🏋️',
    label: 'Gimnasio',
    does: 'Entiende el objetivo, pasa planes y precios, e invita a una clase de prueba.',
    sign: { text: 'GIMNASIO', sub: 'entrenamiento', kind: 'channel', bg: '#111', fg: '#7cf0b0' },
    facade: '#2f3439',
    glow: '#d7e6ff',
    floors: 2,
  },
  {
    id: 'estudio-juridico',
    emoji: '⚖️',
    label: 'Estudio jurídico',
    does: 'Entiende el tema sin dar asesoría por chat y coordina la primera consulta.',
    sign: { text: 'Abogados', sub: 'estudio jurídico', kind: 'painted', bg: '#2b2220', fg: '#e8d2a0', font: 'serif' },
    facade: '#6e6458',
    glow: '#ffd89a',
    floors: 3,
  },
  {
    id: 'ecommerce',
    emoji: '🛍️',
    label: 'Tienda',
    does: 'Confirma precio y stock, explica pago y despacho, y cierra la venta.',
    sign: { text: 'TIENDA', sub: 'ropa y accesorios', kind: 'lightbox', bg: '#ffffff', fg: '#c2410c' },
    facade: '#e7e1d6',
    glow: '#fff0e0',
    floors: 1,
  },
  {
    id: 'otro',
    emoji: '✨',
    label: 'Tu negocio',
    does: 'Describes tu negocio con tus palabras y el agente se arma a su medida.',
    sign: { text: 'TU NEGOCIO', sub: 'el que sea', kind: 'channel', bg: '#111', fg: '#ffb347' },
    facade: '#4a4552',
    glow: '#ffcf8a',
    floors: 2,
  },
]

/** Centro (x) de cada local de la calle de rubros. */
export const streetX = (i: number) => 15.6 + i * 7

/** Datos del producto (no métricas de clientes): lo que trae ZeroVisto hoy. */
/** Solo cifras comprobables: ver app/_landing/resultados.ts. */
export const FACTS = [
  { value: '24/7', label: 'noches, fines de semana y feriados' },
  { value: '3,5 s', label: 'tiempo de respuesta típico, medido' },
  // Sale de lib/plans.ts: el precio del inicio y el de la sección Precios no pueden quedar distintos.
  { value: `$${PLAN_MONTHLY_CLP.BASICO.toLocaleString('es-CL')}`, label: `al mes por 1 agente, más puesta en marcha de $${SETUP_FEE_BY_PLAN.BASICO.toLocaleString('es-CL')} (opción en cuotas)` },
]

/**
 * Por qué se pierden clientes: las dos causas que el dueño reconoce de su día a
 * día, y lo que cambia con el agente. Sin cifras de mercado inventadas: el
 * argumento es el comportamiento que cualquiera ha visto (se va con el primero que contesta).
 */
export const LOSS_CAUSES = [
  {
    icon: 'tarde',
    title: 'Contestas tarde',
    text: 'Estás atendiendo y el WhatsApp se acumula. Cuando respondes, ese cliente ya compró en otra parte.',
  },
  {
    icon: 'cerrado',
    title: 'Tu local está cerrado',
    text: 'Tus clientes escriben de noche, el domingo y el feriado. Mañana ya eligieron a otro.',
  },
]
export const LOSS_FIX = {
  icon: 'agente',
  title: 'Tu agente atiende 24/7',
  text: 'Contesta en segundos, a cualquier hora. Agenda, vende y reserva por ti: ningún cliente queda en visto.',
}

/** Capítulos del riel lateral: toda la página. */
export const RAIL = [
  { id: 'inicio', n: '00', label: 'Inicio' },
  { id: 'llega', n: '01', label: '23:47' },
  { id: 'agenda', n: '02', label: '23:52' },
  { id: 'venta', n: '03', label: '00:06' },
  { id: 'persona', n: '04', label: '02:31' },
  { id: 'amanece', n: '05', label: '08:05' },
  { id: 'rubros', n: '06', label: 'Rubros' },
  { id: 'negocios', n: '07', label: 'Negocios' },
  { id: 'limites', n: '08', label: 'Límites' },
  { id: 'empieza', n: '09', label: 'Empieza' },
  { id: 'final', n: '10', label: 'Esta noche' },
]

export const NAV = [
  { id: 'demo', label: 'Pruébalo' },
  { id: 'rubros', label: 'Rubros' },
  { id: 'mesas', label: 'Reservas' },
  { id: 'precios', label: 'Precios' },
  { id: 'empieza', label: 'Cómo empieza' },
  { id: 'preguntas', label: 'Preguntas' },
]

/**
 * Lo que resuelve en el día a día. Cada punto describe algo que la app hace hoy
 * (responder con tus datos, agendar, tomar pedidos, derivar a una persona): no
 * hay cifras inventadas; el ahorro se calcula con los números de cada uno.
 */

/**
 * Ejemplos de otros rubros, para que se entienda que la app no es solo para un
 * tipo de negocio: la misma atención en distintos casos. Conversaciones de
 * demostración; los negocios son ficticios. Todo lo que hace el agente acá es lo
 * que de verdad hace (carta/catálogo, pedido, agenda, derivación por urgencia).
 */
export interface Caso {
  id: string
  tag: string
  label: string
  title: string
  accent: number[]
  intro: string
  name: string
  place: string
  messages: { who: Who; text: string }[]
  steps: string[]
  /** Mensaje (índice) en el que se cumple cada paso: lo enciende la animación. */
  marks: number[]
  /** Resultado de la conversación: el sello que cierra la escena. */
  done: string
}

export const CASES: Caso[] = [
  {
    id: 'foodtruck',
    tag: '＋',
    label: 'Viernes, hora peak',
    title: 'Fila larga, celular sonando. Igual nadie se queda sin pedir.',
    accent: [5],
    intro:
      'Tú en la plancha, sin mirar el teléfono. El agente le muestra la carta a Nico, toma su pedido y se lo deja listo para retirar.',
    name: 'Pancho Rodante',
    place: 'Food truck · Plaza Ñuñoa · viernes 21:34',
    messages: [
      { who: 'contact', text: 'Hola! siguen abiertos? dónde están hoy?' },
      { who: 'agent', text: '¡Hola! Sí, hasta las 23:00 🔥 Hoy estamos en Plaza Ñuñoa, por Jorge Washington. ¿Te paso la carta?' },
      { who: 'contact', text: 'dale' },
      { who: 'agent', text: 'Aquí va 👇\n• Completo italiano — $3.500\n• Churrasco palta — $5.900\n• Papas fritas (M) — $2.500\n• Bebida en lata — $1.500\n¿Qué te sirvo?' },
      { who: 'contact', text: 'un italiano y papas medianas pa llevar' },
      { who: 'agent', text: 'Anotado 🌭🍟\n1× Completo italiano — $3.500\n1× Papas (M) — $2.500\nTotal $6.000. ¿A qué nombre y para qué hora lo dejo listo?' },
      { who: 'contact', text: 'Nico, lo paso a buscar en 20 min' },
      { who: 'agent', text: 'Listo Nico 🙌 Tu pedido queda para las 21:55. Te aviso apenas salga.' },
      { who: 'agent', text: '¡Nico, tu pedido está listo! 🔥 Te esperamos en Plaza Ñuñoa, Jorge Washington.' },
    ],
    steps: [
      'Respondió dónde está y hasta qué hora — con tus datos.',
      'Mostró la carta con precios — tu catálogo.',
      'Tomó el pedido y calculó el total.',
      'Lo dejó agendado para una hora de retiro.',
      'Le avisó al cliente cuando estuvo listo.',
    ],
    marks: [1, 3, 5, 7, 8],
    done: 'Pedido listo · retiro 21:55',
  },
  {
    id: 'dentista',
    tag: '＋',
    label: 'Una urgencia de noche',
    title: 'Le duele una muela a las 22:10. Mañana es tu paciente.',
    accent: [10, 11],
    intro:
      'La clínica cerró y Camila no puede dormir. El agente entiende la urgencia, le da la primera hora y avisa al equipo.',
    name: 'Clínica Sonrisa',
    place: 'Clínica dental · martes 22:10',
    messages: [
      { who: 'contact', text: 'Hola, me duele una muela hace 2 días y ya no aguanto 😣' },
      { who: 'agent', text: 'Hola, lamento el dolor 🦷 ¿Es un dolor fuerte y constante, o molesta solo con el frío o el dulce? Así veo si te doy una hora de urgencia.' },
      { who: 'contact', text: 'fuerte, no me deja dormir' },
      { who: 'agent', text: 'Entiendo. Te doy la primera hora disponible y aviso al equipo para que te prioricen. ¿Te atiendes por Isapre, Fonasa o particular?' },
      { who: 'contact', text: 'Fonasa' },
      { who: 'agent', text: 'Perfecto. Tengo mañana a las 9:30 o a las 11:00 con el Dr. Rojas. ¿Cuál te acomoda? Dime tu nombre y te la dejo agendada.' },
      { who: 'contact', text: '9:30, soy Camila' },
      { who: 'agent', text: 'Listo Camila, quedaste mañana a las 9:30 con el Dr. Rojas (urgencia por dolor). Le avisé al equipo para que te reciban apenas llegues. Si el dolor empeora esta noche, escríbenos.' },
    ],
    steps: [
      'Entendió qué necesitaba y midió la urgencia.',
      'Preguntó por Isapre, Fonasa o particular — como en Chile.',
      'Ofreció horas reales de tu agenda.',
      'Agendó la hora con el profesional.',
      'Avisó al equipo para priorizar la urgencia.',
    ],
    marks: [1, 3, 5, 7, 7],
    done: 'Hora agendada · mañana 9:30 · con prioridad',
  },
]

/**
 * El ejemplo de reservas: se actúa igual que los de arriba (chat que avanza con
 * el scroll y pasos que se encienden), pero su escena 3D es Altura Bistró
 * (`AlturaCaso.tsx`), que sigue la conversación. No va en `CASES` porque su
 * sección tiene su propio diseño.
 */
export const RESERVA_CASO: Caso = {
  id: 'mesas',
  tag: 'Nuevo',
  label: 'Restaurantes',
  title: 'Te piden mesa en plena hora peak. El agente la reserva.',
  accent: [10],
  intro:
    'Tú atiendes el salón. El agente ofrece una mesa libre, le dice dónde se va a sentar y la deja reservada.',
  name: 'Altura Bistró',
  place: 'Restaurante · pisos 11 y 12 · jueves 18:42',
  messages: [
    { who: 'contact', text: 'Hola! ¿tienen mesa para 4 el sábado a las 20:30? 🙏' },
    {
      who: 'agent',
      text: '¡Hola! Sí, hay lugar 🙌 ¿Tienen alguna preferencia? Tenemos ventanal con vista a la Torre Titanium, ventanal hacia la cordillera o la terraza del piso 12.',
    },
    { who: 'contact', text: 'con vista a la torre porfa, es un cumpleaños 🎂' },
    {
      who: 'agent',
      text: 'Te dejo la Mesa 3 del piso 11, junto al ventanal frente a la Torre Titanium 🌇 A esa hora te toca el atardecer de frente. ¿A nombre de quién la reservo?',
    },
    { who: 'contact', text: 'Camila Soto' },
    { who: 'agent', text: 'Listo, Camila ✨ Sábado 20:30, 4 personas, Mesa 3 frente a la Torre Titanium. Anoté que es un cumpleaños.' },
    {
      who: 'agent',
      text: 'Te la guardamos hasta las 20:45 (15 minutos de tolerancia). Si no alcanzas a llegar, se libera para otros clientes. ¡Te esperamos!',
    },
  ],
  steps: [
    'Preguntó la preferencia: torre, cordillera o terraza.',
    'Revisó el croquis y las reservas: la Mesa 3 estaba libre.',
    'Le contó dónde queda la mesa, no solo el número.',
    'Reservó a su nombre, con la nota del cumpleaños.',
    'Avisó la tolerancia: la mesa se guarda 15 minutos.',
  ],
  marks: [1, 3, 3, 5, 6],
  done: 'Mesa 3 reservada · sábado 20:30 · se guarda hasta 20:45',
}

export const STEPS = [
  { title: 'Elige tu rubro', text: 'El agente parte con el tono y las preguntas de tu tipo de negocio. Tú ajustas lo que quieras.' },
  {
    title: 'Cárgale tu información',
    text: 'Precios, horarios, servicios y productos. Sube tu carta en foto, PDF o Excel. El agente solo afirma lo que cargaste.',
  },
  { title: 'Conectamos tus canales', text: 'Dejamos tu WhatsApp conectado y verificado. Antes lo pruebas en el simulador, escribiendo como si fueras el cliente.' },
  { title: 'Tú te dedicas a tu negocio', text: 'El agente atiende. Tú recibes las horas agendadas, los pedidos registrados y los casos que necesitan a una persona.' },
]

export const GUARDRAILS = [
  { title: 'No inventa', text: 'Solo afirma lo que cargaste: precios, horarios, servicios, stock. Si no lo sabe, lo dice o pasa el caso.' },
  { title: 'Se detiene cuando corresponde', text: 'Si el cliente reclama o pide una persona, el agente se pausa. Tú respondes desde el panel y se lo devuelves cuando quieras.' },
  { title: 'Tiene tope mensual', text: 'Cada plan incluye una cantidad de respuestas al mes y la ves en tu resumen. Si se agota, tu cliente recibe un aviso en vez de quedar en visto, y tú, un aviso en tu panel.' },
  { title: 'Si algo falla, avisa', text: 'Si la IA se cae o la plataforma entra en mantención, tu cliente recibe un mensaje claro. Sus mensajes quedan guardados para tu equipo.' },
]

export const MULTI = [
  { title: 'Cada negocio, lo suyo', text: 'Conversaciones, agenda, catálogo, canales y conocimiento viven separados por negocio. Lo de uno nunca se mezcla con lo de otro.' },
  { title: 'Dueños y equipo', text: 'Invita a tu gente con el rol que corresponde. El dueño administra; el equipo atiende las conversaciones.' },
  { title: 'Un solo ingreso', text: 'Si tienes más de un negocio, los ves todos desde la misma cuenta y cambias de uno a otro con un clic.' },
]

/**
 * Integraciones: solo lo que funciona hoy (`live`). Lo que está en la hoja de
 * ruta no se muestra; `soon` queda para cuando se quiera anunciar algo antes.
 * Se nombran por su nombre (sin sus logos, para no usar marcas de terceros).
 */
export type IntegrationStatus = 'live' | 'soon'
export const INTEGRATIONS: { name: string; emoji: string; text: string; group: string; status: IntegrationStatus }[] = [
  { name: 'WhatsApp Business', emoji: '💬', text: 'Atiende donde ya te escriben.', group: 'Canales', status: 'live' },
  { name: 'Notas de voz', emoji: '🎤', text: 'Escucha los audios que manda el cliente y le responde.', group: 'Canales', status: 'live' },
  { name: 'Shopify', emoji: '🛍️', text: 'Productos, tallas y stock al día, cada hora.', group: 'Tienda', status: 'live' },
  { name: 'Jumpseller', emoji: '🛒', text: 'Importa productos, precios y stock desde tu tienda.', group: 'Tienda', status: 'live' },
  { name: 'WooCommerce', emoji: '🧩', text: 'Importa tu catálogo y precios desde tu tienda WordPress.', group: 'Tienda', status: 'live' },
  { name: 'Tiendanube', emoji: '☁️', text: 'Catálogo, variantes y precios de oferta sincronizados.', group: 'Tienda', status: 'live' },
  { name: 'Bsale', emoji: '📦', text: 'Precios con IVA y stock de todas tus sucursales.', group: 'Stock', status: 'live' },
  { name: 'Google Calendar', emoji: '📅', text: 'Las horas que toma el agente llegan a tu calendario.', group: 'Agenda', status: 'live' },
  { name: 'Google Sheets', emoji: '📊', text: 'Pedidos y contactos en tu planilla, siempre al día.', group: 'Oficina', status: 'live' },
  { name: 'Reservas de mesa', emoji: '🍽️', text: 'Dibuja tu salón y el agente reserva la mesa por chat.', group: 'Agenda', status: 'live' },
  { name: 'Seguimiento automático', emoji: '🔁', text: 'Retoma a quien no cerró y recuerda la hora agendada.', group: 'Ventas', status: 'live' },
  { name: 'AgendaPro', emoji: '🗓️', text: 'Si ya agendas en AgendaPro, el agente consulta tus horas reales y reserva ahí mismo.', group: 'Agenda', status: 'live' },
  { name: 'Informe mensual', emoji: '📈', text: 'Cada mes en tu panel: conversaciones, horas, pedidos y el tiempo que no pasaste contestando.', group: 'Ventas', status: 'live' },
  { name: 'Tablero de ventas', emoji: '🎯', text: 'Cada cliente en su etapa, con vendedor a cargo y de dónde llegó.', group: 'Ventas', status: 'live' },
  { name: 'Campañas', emoji: '📣', text: 'Un mensaje a un grupo de clientes, por etapa o por canal.', group: 'Ventas', status: 'live' },
  { name: 'Khipu', emoji: '🏦', text: 'El cliente transfiere por un link y el pago se confirma solo.', group: 'Cobros', status: 'live' },
  { name: 'Editar con IA', emoji: '✨', text: 'Corriges al agente hablándole; te muestra el cambio antes de guardar.', group: 'El agente', status: 'live' },
  { name: 'Carta en foto, PDF o Excel', emoji: '📄', text: 'Sube tu carta como la tengas: productos y precios se cargan solos.', group: 'Catálogo', status: 'live' },
  { name: 'Mercado Pago', emoji: '💳', text: 'El agente manda el link de pago y marca el pedido como pagado.', group: 'Cobros', status: 'live' },
  { name: 'Comprobantes', emoji: '🧾', text: 'Lee la foto de la transferencia y revisa monto y cuenta por ti.', group: 'Cobros', status: 'live' },
]

/**
 * Preguntas que frenan una venta. Son las que más nos hacen antes de contratar:
 * cada respuesta dice lo que el sistema hace hoy, sin promesas.
 */
export const FAQ: { q: string; a: string }[] = [
  {
    q: '¿Tengo que cambiar mi número de WhatsApp?',
    a: 'No. Trabajamos con el número que ya repartiste. Lo conectamos a la API oficial de WhatsApp Business de Meta, así que tus clientes te siguen escribiendo al mismo número de siempre.',
  },
  {
    q: '¿Es legal y seguro usar un agente en WhatsApp?',
    a: 'Sí. Usamos la conexión oficial de Meta, no un celular con un programa encima: no hay riesgo de que te bloqueen la cuenta. Los datos de cada negocio quedan separados y las claves se guardan cifradas.',
  },
  {
    q: '¿Puedo tomar yo la conversación cuando quiera?',
    a: 'Sí. Cuando una persona de tu equipo responde desde el panel, el agente se queda callado en ese chat hasta que ustedes lo vuelvan a activar. Además, si el cliente se enoja o pide hablar con alguien, el agente deriva solo y te avisa.',
  },
  {
    q: '¿El agente puede inventar precios o prometer cosas que no son?',
    a: 'No. Responde solo con lo que tú cargaste: tu carta o catálogo, tus precios, tus horarios y tus respuestas. Si algo no está, dice que lo confirma y te lo deja anotado, en vez de inventar.',
  },
  {
    q: '¿Cuánto demora dejarlo andando?',
    a: 'Lo normal es tenerlo atendiendo en tu número en pocos días: tú nos pasas tu información y nosotros hacemos la conexión, cargamos tu catálogo y lo probamos contigo antes de encenderlo.',
  },
  {
    q: '¿Sirve si tengo más de un local o más de un negocio?',
    a: `Sí. Cada negocio tiene su agente, su catálogo y sus conversaciones por separado, y tú los manejas todos desde la misma cuenta. El precio va por cantidad de agentes: plan Pro hasta 3 ($${PLAN_MONTHLY_CLP.NEGOCIOS.toLocaleString('es-CL')} al mes) e Ilimitado desde 4 ($${PLAN_MONTHLY_CLP.ILIMITADO.toLocaleString('es-CL')} al mes), con una sola puesta en marcha por plan.`,
  },
  {
    q: '¿Meta me cobra aparte por los mensajes?',
    a: `Sí, desde octubre de 2026 Meta cobra en Chile por responder, pero con un tramo gratis: las primeras ${META_FREE_REPLIES_PER_NUMBER.toLocaleString('es-CL')} respuestas del mes de cada número no tienen costo, y desde ahí son unos $${META_REPLY_CLP.toLocaleString('es-CL')} por respuesta. Lo cobra Meta directo en tu cuenta de Meta, no ZeroVisto. Por ejemplo, si el agente responde 1.500 mensajes en el mes, a Meta le pagas unos $${META_EXAMPLE_1500.toLocaleString('es-CL')}. Los mensajes que inicias tú con una plantilla, como recordatorios o campañas, se cobran aparte según la tarifa de Meta.`,
  },
  {
    q: '¿Puedo pagar la puesta en marcha en cuotas?',
    a: `Sí. La pagas en 3 cuotas con tarjeta de crédito: por ejemplo, la del plan Básico, de $${SETUP_FEE_BY_PLAN.BASICO.toLocaleString('es-CL')}, queda en 3 cuotas de $${Math.round(SETUP_FEE_BY_PLAN.BASICO / 3).toLocaleString('es-CL')}. La mensualidad se cobra mes a mes y no hay permanencia.`,
  },
  {
    q: '¿Sirve para una clínica, una consulta o un estudio jurídico?',
    a: 'Sí, con cuidado especial: el agente pide solo lo necesario para agendar (nombre, servicio, horario y previsión), no pide diagnósticos ni detalles del caso, y nunca da indicaciones médicas ni asesoría legal. Las conversaciones quedan solo en la cuenta de tu negocio y puedes borrarlas desde el panel. El detalle está en nuestra política de privacidad.',
  },
  {
    q: '¿Puedo pausarlo en temporada baja?',
    a: 'Sí, hasta 3 meses al año. Nos avisas por WhatsApp y lo pausamos: mientras está en pausa no se te cobra y el agente no contesta solo. Cuando quieras lo reanudamos y todo queda como estaba.',
  },
  {
    q: '¿Qué pasa si quiero dejarlo?',
    a: 'Avisas y lo damos de baja. No hay permanencia ni multa: el mes ya pagado sigue andando hasta que termine. Tu número y tus clientes son tuyos y se quedan contigo.',
  },
  {
    q: '¿Emiten factura?',
    a: 'Sí. Somos una empresa chilena con inicio de actividades en el SII y emitimos factura electrónica por la puesta en marcha y por la mensualidad.',
  },
]

