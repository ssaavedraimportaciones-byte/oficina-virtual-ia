/**
 * Blog. Es el canal por el que la competencia chilena consigue clientes:
 * artículos que aparecen en Google cuando un dueño de negocio busca "cuánto
 * cuesta un agente de IA para WhatsApp" y termina contactándolos.
 *
 * El contenido es honesto: explica de verdad, no promete cifras inventadas, y
 * cierra ofreciendo probar ZeroVisto. Tono cálido y profesional, el mismo de
 * la marca. Las páginas son estáticas (rápidas y buenas para buscadores).
 */

export type Block =
  | { t: 'p'; text: string }
  | { t: 'h2'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'quote'; text: string }

export interface Article {
  slug: string
  title: string
  /** Para el listado y el <meta description>. */
  description: string
  /** Fecha ISO, para orden y datos estructurados. */
  date: string
  /** Etiqueta corta de categoría. */
  tag: string
  readMinutes: number
  body: Block[]
}

export const ARTICLES: Article[] = [
  {
    slug: 'cuanto-cuesta-agente-ia-whatsapp-chile',
    title: 'Cuánto cuesta un agente de IA para WhatsApp en Chile (2026)',
    description:
      'Precios reales de un agente de IA para WhatsApp en Chile: qué incluye cada rango, qué cobra Meta por los mensajes y cómo saber si te conviene. Sin letra chica.',
    date: '2026-12-12',
    tag: 'Precios',
    readMinutes: 5,
    body: [
      { t: 'p', text: 'Es la primera pregunta que hace todo dueño de negocio, y casi nadie la responde claro. Acá van los números reales del mercado chileno en 2026, para que compares sin sorpresas.' },
      { t: 'h2', text: 'Hay tres rangos, y conviene entenderlos' },
      { t: 'p', text: 'No todos los "chatbots" son lo mismo. En Chile vas a encontrar, a grandes rasgos, tres niveles:' },
      {
        t: 'ul',
        items: [
          'Bots simples, de menú y respuestas fijas (sin inteligencia artificial de verdad): desde unos $15.000 al mes. Responden botones, pero no entienden lo que la persona escribe.',
          'Agentes con IA que conversan de verdad, entienden lenguaje natural, agendan, cobran y toman pedidos: suelen ir entre $50.000 y $200.000 al mes, según el tamaño del negocio y lo que hagan.',
          'Desarrollos a medida integrados a sistemas internos: implementación desde $400.000 y mensualidades sobre $200.000. Para empresas grandes con necesidades específicas.',
        ],
      },
      { t: 'p', text: 'La mayoría de las pymes está en el segundo rango. Ahí es donde un agente se paga solo con los clientes que hoy se pierden por no contestar a tiempo.' },
      { t: 'h2', text: 'El costo que casi nadie te menciona: Meta' },
      { t: 'p', text: 'Usar WhatsApp de forma profesional (con la API oficial, sin riesgo de que te bloqueen el número) tiene un costo aparte que cobra Meta, no el proveedor del agente. En Chile, responder a quien te escribió es muy barato o gratis dentro de las primeras conversaciones del mes; lo que cuesta un poco más son los mensajes de campañas masivas. Es un costo bajo para un negocio normal, pero es honesto decirlo de entrada.' },
      { t: 'h2', text: 'Dos pagos, no uno' },
      { t: 'p', text: 'Un agente serio tiene dos partes: la mensualidad y una puesta en marcha única al empezar. La puesta en marcha es el trabajo de dejarlo funcionando: conectar tu número, cargar tu información, entrenar al agente con tu forma de atender y probarlo contigo antes de encenderlo. No es un costo de entrada arbitrario: es trabajo hecho para que el primer día ya atienda bien.' },
      { t: 'h2', text: '¿Cómo sé si me conviene?' },
      { t: 'p', text: 'La cuenta es simple: piensa cuánto te deja un cliente promedio. Si cada hora agendada o cada pedido te deja $20.000, y hoy se te escapan dos o tres clientes al mes porque nadie contestó a tiempo —de noche, un domingo, en hora peak—, el agente ya se pagó. La pregunta no es cuánto cuesta, sino cuánto te está costando no tenerlo.' },
      { t: 'p', text: 'En ZeroVisto la mensualidad parte en $39.990 por un agente y sube solo con la cantidad de agentes (locales o números de WhatsApp), con una puesta en marcha única por plan, pagable en 3 cuotas. Somos una empresa chilena, emitimos factura y damos soporte en tu horario.' },
    ],
  },
  {
    slug: 'no-perder-clientes-whatsapp-noche-fin-de-semana',
    title: 'Cómo dejar de perder clientes que escriben de noche o el fin de semana',
    description:
      'La mayoría de los mensajes de WhatsApp llegan cuando el negocio está cerrado. Te contamos por qué se pierden esos clientes y cómo atenderlos sin estar pegado al teléfono.',
    date: '2026-12-11',
    tag: 'Atención',
    readMinutes: 4,
    body: [
      { t: 'p', text: 'Un cliente te escribe a las 23:40 preguntando si tienes hora para mañana. Nadie contesta. A la mañana siguiente ya agendó en otro lado. No fue el precio ni el servicio: fue el silencio.' },
      { t: 'h2', text: 'El problema no es tu equipo, es el horario' },
      { t: 'p', text: 'Las personas escriben cuando pueden: después del trabajo, en la noche, el fin de semana. Justo cuando tú y tu equipo están descansando o atendiendo a alguien más. Pedirle a una persona que conteste WhatsApp 24/7 no es realista ni sano. Y dejar los mensajes para "mañana" significa perder a los que no esperan.' },
      { t: 'h2', text: 'Qué pasa cuando alguien responde al instante' },
      { t: 'p', text: 'Responder rápido no es solo cortesía: cambia el resultado. Quien recibe respuesta enseguida siente que lo atienden, que hay alguien al otro lado, y decide ahí mismo. Quien queda en visto se enfría y busca otra opción.' },
      { t: 'quote', text: 'El cliente no se fue por caro. Se fue porque alguien más le contestó primero.' },
      { t: 'h2', text: 'Un agente de IA no reemplaza a tu equipo: lo cubre' },
      { t: 'p', text: 'La idea no es sacar a las personas de la atención, sino que nadie quede sin respuesta cuando ellas no pueden. Un agente bien configurado contesta con la información real de tu negocio, agenda, toma el pedido o reserva la mesa, y cuando el caso necesita a una persona —un reclamo, algo delicado— lo deriva y avisa al equipo. Tú ves todo en un panel y retomas cuando quieras.' },
      { t: 'ul', items: [
        'Responde de noche, fines de semana y en hora peak, siempre con tus datos.',
        'Agenda horas, toma pedidos y reserva mesas dentro de la misma conversación.',
        'Deriva a una persona cuando hace falta, sin dejar al cliente esperando.',
        'Retoma solo a quien preguntó y no cerró, con tu permiso.',
      ] },
      { t: 'p', text: 'Esa es la idea detrás de ZeroVisto: que ningún cliente más quede en visto, sin que tengas que vivir pegado al teléfono.' },
    ],
  },
  {
    slug: 'agente-ia-vs-contratar-persona-whatsapp',
    title: 'Agente de IA o contratar a alguien para contestar WhatsApp: ¿qué conviene?',
    description:
      'Comparamos con honestidad un agente de IA y contratar a una persona para atender WhatsApp: costo, horarios, calidad y cuándo conviene cada uno.',
    date: '2026-12-10',
    tag: 'Comparación',
    readMinutes: 5,
    body: [
      { t: 'p', text: 'Si tu WhatsApp ya no da abasto, tienes dos caminos: sumar una persona que conteste o poner un agente de IA. Ninguno es la respuesta para todos. Esta es la comparación honesta.' },
      { t: 'h2', text: 'Horario' },
      { t: 'p', text: 'Una persona cubre su turno. Un agente cubre las 24 horas, los 7 días, sin feriados ni licencias. Si la mayoría de tus mensajes llegan fuera del horario de oficina, ahí la diferencia es grande.' },
      { t: 'h2', text: 'Costo' },
      { t: 'p', text: 'Una persona dedicada a atención en Chile cuesta, con todo incluido, bastante más que un plan de agente al mes. El agente no reemplaza un buen vendedor cerrando ventas complejas, pero para responder las preguntas repetidas —precios, horarios, disponibilidad, tomar un pedido simple— sale una fracción.' },
      { t: 'h2', text: 'Calidad y consistencia' },
      { t: 'p', text: 'Una persona tiene criterio, empatía y maneja lo inesperado mejor que cualquier máquina. Pero se cansa, se equivoca al final del día y no siempre responde igual. Un agente responde siempre con la misma información correcta y nunca de mal humor, aunque sepa menos de los casos raros. Por eso lo mejor suele ser combinarlos.' },
      { t: 'h2', text: 'La respuesta corta' },
      { t: 'ul', items: [
        'Si tus mensajes son sobre todo preguntas repetidas y quieres no perder a nadie fuera de horario: un agente conviene y se paga rápido.',
        'Si tu venta es larga, consultiva y de alto valor por cliente: una persona sigue siendo clave para cerrar.',
        'Lo ideal para la mayoría: el agente filtra, responde y agenda; la persona entra cuando el caso lo amerita.',
      ] },
      { t: 'p', text: 'ZeroVisto está pensado justo para eso: el agente atiende y cuando hace falta alguien de tu equipo, deriva y avisa. No pierdes el trato humano; lo reservas para donde de verdad importa.' },
    ],
  },
  {
    slug: 'whatsapp-business-api-vs-app-normal-chile',
    title: 'WhatsApp Business API vs la app normal: cuál necesitas para automatizar',
    description:
      'La diferencia entre la app de WhatsApp Business y la API oficial, por qué importa para automatizar con IA sin que te bloqueen, y cómo empezar en Chile.',
    date: '2026-12-09',
    tag: 'Guía',
    readMinutes: 4,
    body: [
      { t: 'p', text: 'Si vas a automatizar tu WhatsApp con un agente, lo primero es entender una diferencia que casi nadie explica bien: no es lo mismo la app de WhatsApp Business que la API oficial.' },
      { t: 'h2', text: 'La app de WhatsApp Business' },
      { t: 'p', text: 'Es la que descargas gratis y usas en el celular. Sirve para atender a mano, poner respuestas rápidas y un catálogo simple. Pero no está hecha para conectar un agente de IA: las herramientas que prometen automatizarla "por fuera" funcionan con un celular espejeando la cuenta, y eso va contra las reglas de WhatsApp. El riesgo real es que te bloqueen el número, con todos tus contactos dentro.' },
      { t: 'h2', text: 'La API oficial (WhatsApp Business Platform)' },
      { t: 'p', text: 'Es la vía que Meta ofrece para que un sistema externo —un agente de IA, un CRM— atienda tu número de forma legítima. Es estable, no te arriesga el bloqueo, y permite cosas que la app no: responder automáticamente con tu información, enviar recordatorios aprobados, medir todo. Es lo que usan las empresas que automatizan en serio.' },
      { t: 'h2', text: '¿Tengo que cambiar de número?' },
      { t: 'p', text: 'No necesariamente. Se puede conectar el número que ya repartiste a la API oficial. El trámite ante Meta tiene algunos pasos (verificar el negocio, conectar el número), y ahí es donde conviene que alguien te lo deje hecho en vez de pelear con la documentación de Meta.' },
      { t: 'h2', text: 'Cómo empezar sin complicarte' },
      { t: 'p', text: 'En ZeroVisto, la puesta en marcha incluye dejar tu número conectado y verificado ante Meta, con tu información cargada y el agente probado. Tú no tocas la parte técnica: nos encargamos de que el primer día ya atienda bien, con la API oficial y sin riesgo para tu cuenta.' },
    ],
  },
]

export function getArticle(slug: string): Article | undefined {
  return ARTICLES.find((a) => a.slug === slug)
}

export const ARTICLES_SORTED = [...ARTICLES].sort((a, b) => (a.date < b.date ? 1 : -1))

export function formatBlogDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${d} de ${meses[m - 1]} de ${y}`
}
