import { prisma } from './db'
import { graph, graphPost, resolveWabaId } from './metaConnect'
import { decryptCredentials } from './store'
import { resolveCredentials, sendWhatsAppTemplate } from './whatsapp'
import type { Business } from './types'

/**
 * Plantillas de WhatsApp.
 *
 * Meta solo deja escribirle libremente a alguien que escribió en las últimas
 * 24 horas. Pasado ese plazo —una hora agendada para la semana que viene, un
 * cliente que no vuelve hace un mes, el aviso a un vendedor que nunca le
 * escribió al número del negocio— hay que usar una plantilla que Meta
 * aprobó antes.
 *
 * Acá se leen las plantillas aprobadas de la cuenta del negocio, el dueño
 * elige cuál usar para cada caso, y se envían. No se inventa ninguna: si el
 * negocio no eligió una, el mensaje simplemente no sale y queda anotado por
 * qué.
 */

/** Para qué sirve cada plantilla. El negocio elige una aprobada para cada uso. */
export const TEMPLATE_USES = ['recordatorio', 'vendedor', 'reactivacion'] as const
export type TemplateUse = (typeof TEMPLATE_USES)[number]

export const USE_LABEL: Record<TemplateUse, string> = {
  recordatorio: 'Recordar una hora agendada',
  vendedor: 'Avisarle a quien atiende',
  reactivacion: 'Volver a escribirle a un cliente',
}

export const USE_HINT: Record<TemplateUse, string> = {
  recordatorio: 'Para las horas tomadas con días de anticipación, cuando ya pasaron 24 horas desde el último mensaje.',
  vendedor: 'Para que a tu vendedor le llegue el aviso aunque no le haya escrito al número del negocio.',
  reactivacion: 'Para escribirle a alguien que no te habla hace rato, con tu permiso y el suyo.',
}

/** Texto sugerido para crear cada plantilla en Meta, con sus variables. */
export const USE_SAMPLE: Record<TemplateUse, { name: string; body: string; vars: string[] }> = {
  recordatorio: {
    name: 'recordatorio_hora',
    body: 'Hola {{1}}, te recordamos tu hora de {{2}} para {{3}}. ¿Nos confirmas? Si necesitas cambiarla, respóndenos por aquí.',
    vars: ['Nombre del cliente', 'Servicio', 'Cuándo'],
  },
  vendedor: {
    name: 'aviso_vendedor',
    body: 'Hola {{1}}, te toca atender a {{2}}. Motivo: {{3}}. Entra al panel para responderle.',
    vars: ['Nombre de quien atiende', 'Nombre del cliente', 'Motivo'],
  },
  reactivacion: {
    name: 'volvemos_a_escribir',
    body: 'Hola {{1}}, te escribimos de {{2}}. Quedó pendiente tu consulta: ¿te ayudamos a cerrarla?',
    vars: ['Nombre del cliente', 'Nombre del negocio'],
  },
}

export interface TemplateChoice {
  name: string
  language: string
  /** Cuántas variables ({{1}}, {{2}}…) tiene el cuerpo: hay que mandarlas todas. */
  vars: number
}

export type TemplateMap = Partial<Record<TemplateUse, TemplateChoice>>

export interface MetaTemplate {
  name: string
  language: string
  status: string
  category: string
  body: string
  vars: number
}

/** Cuenta las variables {{n}} del cuerpo: Meta exige mandar exactamente esas. */
export function countVars(body: string): number {
  const found = [...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]))
  return found.length === 0 ? 0 : Math.max(...found)
}

export function getTemplates(business: { templates?: unknown }): TemplateMap {
  const raw = business.templates
  if (!raw || typeof raw !== 'object') return {}
  const out: TemplateMap = {}
  for (const use of TEMPLATE_USES) {
    const value = (raw as Record<string, unknown>)[use]
    if (!value || typeof value !== 'object') continue
    const { name, language, vars } = value as Record<string, unknown>
    if (typeof name === 'string' && typeof language === 'string') {
      out[use] = { name, language, vars: typeof vars === 'number' ? vars : 0 }
    }
  }
  return out
}

export async function loadTemplates(businessId: string): Promise<TemplateMap> {
  const row = await prisma.business.findUnique({ where: { id: businessId }, select: { templates: true } })
  return getTemplates(row ?? {})
}

export async function saveTemplate(businessId: string, use: TemplateUse, choice: TemplateChoice | null): Promise<TemplateMap> {
  const current = await loadTemplates(businessId)
  if (choice) current[use] = choice
  else delete current[use]
  await prisma.business.update({ where: { id: businessId }, data: { templates: current as object } })
  return current
}

interface MetaTemplateRow {
  name?: string
  status?: string
  language?: string
  category?: string
  components?: Array<{ type?: string; text?: string }>
}

/**
 * Las plantillas que Meta ya aprobó para la cuenta del negocio. Si el token
 * no alcanza o el negocio todavía no conectó su número, se dice por qué en
 * vez de devolver una lista vacía que parezca un error del panel.
 */
export async function fetchApprovedTemplates(
  business: Business,
): Promise<{ ok: true; templates: MetaTemplate[] } | { ok: false; reason: string }> {
  const { token, phoneNumberId } = resolveCredentials(decryptCredentials(business.credentials))
  if (!token || !phoneNumberId) {
    return { ok: false, reason: 'Primero conecta tu número de WhatsApp en «Dónde atiende».' }
  }
  const wabaId = await resolveWabaId(phoneNumberId, token).catch(() => null)
  if (!wabaId) {
    return {
      ok: false,
      reason: 'No pudimos leer tu cuenta de WhatsApp Business. Vuelve a conectar el número desde «Dónde atiende».',
    }
  }
  try {
    const data = await graph<{ data?: MetaTemplateRow[] }>(
      `${wabaId}/message_templates?fields=name,status,language,category,components&limit=100`,
      token,
    )
    const templates = (data.data ?? [])
      .filter((t) => (t.status ?? '').toUpperCase() === 'APPROVED')
      .map((t) => {
        const body = t.components?.find((c) => (c.type ?? '').toUpperCase() === 'BODY')?.text ?? ''
        return {
          name: t.name ?? '',
          language: t.language ?? 'es',
          status: t.status ?? '',
          category: t.category ?? '',
          body,
          vars: countVars(body),
        }
      })
      .filter((t) => t.name)
    return { ok: true, templates }
  } catch (error) {
    return {
      ok: false,
      reason: `Meta no entregó tus plantillas (${error instanceof Error ? error.message : 'error desconocido'}).`,
    }
  }
}

/**
 * Crea en Meta la plantilla sugerida para un uso, con el texto y los ejemplos
 * ya armados. Meta la revisa (suele tardar minutos) y queda aprobada o
 * rechazada; el panel la encuentra después con «Buscar mis plantillas».
 *
 * Las plantillas son de la cuenta del negocio, no nuestras: esto solo le
 * ahorra el formulario de Meta al dueño, que es quien aprieta el botón.
 */
export async function createSampleTemplate(
  business: Business,
  use: TemplateUse,
): Promise<{ ok: true; name: string; id: string } | { ok: false; reason: string }> {
  const { token, phoneNumberId } = resolveCredentials(decryptCredentials(business.credentials))
  if (!token || !phoneNumberId) {
    return { ok: false, reason: 'Primero conecta tu número de WhatsApp en «Dónde atiende».' }
  }
  const wabaId = await resolveWabaId(phoneNumberId, token).catch(() => null)
  if (!wabaId) {
    return { ok: false, reason: 'No pudimos leer tu cuenta de WhatsApp Business. Vuelve a conectar el número.' }
  }

  const sample = USE_SAMPLE[use]
  // Ejemplos de relleno: Meta los exige para revisar la plantilla, y son lo
  // que el revisor ve en lugar de las llaves.
  const examples: Record<TemplateUse, string[]> = {
    recordatorio: ['Ana', 'Corte de pelo', 'mañana a las 11:00'],
    vendedor: ['Sofía', 'Ana Pérez', 'Pide hablar con alguien'],
    reactivacion: ['Ana', business.config.businessName],
  }

  try {
    const created = await graphPost<{ id?: string; status?: string }>(`${wabaId}/message_templates`, token, {
      name: sample.name,
      category: 'UTILITY',
      language: 'es',
      parameter_format: 'positional',
      components: [
        {
          type: 'BODY',
          text: sample.body,
          example: { body_text: [examples[use].slice(0, countVars(sample.body))] },
        },
      ],
    })
    if (!created.id) return { ok: false, reason: 'Meta no devolvió la plantilla creada.' }
    // Queda elegida de una vez: cuando Meta la apruebe, ya está en uso.
    await saveTemplate(business.id, use, { name: sample.name, language: 'es', vars: countVars(sample.body) })
    return { ok: true, name: sample.name, id: created.id }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'error desconocido'
    // El caso más común: ya existe una con ese nombre.
    if (/already exists|duplicate/i.test(detail)) {
      await saveTemplate(business.id, use, { name: sample.name, language: 'es', vars: countVars(sample.body) })
      return { ok: false, reason: `Ya tenías una plantilla llamada «${sample.name}». La dejamos elegida para este uso.` }
    }
    return { ok: false, reason: `Meta no aceptó la plantilla: ${detail}` }
  }
}

export type TemplateSend =
  | { sent: true }
  | { sent: false; reason: 'sin_plantilla' | 'faltan_datos' | 'error'; detail: string }

/**
 * Manda una plantilla ya elegida por el negocio. `values` van en el orden de
 * las variables; si la plantilla pide más de las que hay, no se manda: un
 * mensaje con un hueco es peor que no mandarlo.
 */
export async function sendTemplateFor(
  business: Business,
  use: TemplateUse,
  to: string,
  values: string[],
): Promise<TemplateSend> {
  const choice = (await loadTemplates(business.id))[use]
  if (!choice) {
    return { sent: false, reason: 'sin_plantilla', detail: `El negocio no eligió plantilla para «${USE_LABEL[use]}».` }
  }
  if (choice.vars > values.length) {
    return {
      sent: false,
      reason: 'faltan_datos',
      detail: `La plantilla «${choice.name}» pide ${choice.vars} datos y tenemos ${values.length}.`,
    }
  }
  try {
    await sendWhatsAppTemplate(
      to,
      choice.name,
      choice.language,
      values.slice(0, choice.vars),
      decryptCredentials(business.credentials),
    )
    return { sent: true }
  } catch (error) {
    return { sent: false, reason: 'error', detail: error instanceof Error ? error.message : 'error desconocido' }
  }
}
