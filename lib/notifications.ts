import { appUrl } from './auth'
import { prisma } from './db'
import { sendTemplateFor } from './plantillas'
import { decryptCredentials } from './store'
import { sendWhatsAppMessage } from './whatsapp'
import { handoffEmail, newConversationEmail, paymentToReviewEmail, quotaReachedEmail, sendEmail, stockAlertEmail } from './email'
import type { AgentUsage } from './usage'
import type { Business, Conversation } from './types'

/**
 * Avisa a los dueños del negocio cuando entra una conversación nueva (no en
 * cada mensaje: eso saturaría de mails a cualquier negocio con algo de
 * tráfico). Best-effort — nunca debe frenar ni fallar el pipeline del
 * agente, que ya le respondió al cliente para cuando esto se llama.
 */
export async function notifyNewConversation(business: Business, conversation: Conversation): Promise<void> {
  const url = `${appUrl()}/panel/${business.id}/conversaciones/${conversation.id}`
  await emailOwners(
    business.id,
    newConversationEmail(business.config.businessName, conversation.contactName, url),
  )
}

/**
 * Avisa que el agente derivó una conversación. A diferencia de una
 * conversación nueva, acá el cliente está esperando a una persona: si nadie
 * se entera, queda sin respuesta.
 */
export async function notifyHandoff(
  business: Business,
  conversation: Conversation,
  reason: string,
): Promise<void> {
  const url = `${appUrl()}/panel/${business.id}/conversaciones/${conversation.id}`
  await emailOwners(
    business.id,
    handoffEmail(business.config.businessName, conversation.contactName, reason, url),
  )
  await alertTeamByWhatsApp(business, conversation, reason)
}

/**
 * El correo solo no alcanza: un dueño que no mira su casilla deja al cliente en visto. Si la
 * conversación no quedó asignada a nadie (autoAssign no encontró a quién), se avisa por WhatsApp
 * a los vendedores activos que cargaron su número (con plantilla si no escribieron en 24 h, ver
 * `notifyAssignment`). Si ya tiene vendedor asignado, ese aviso ya salió desde la herramienta. El
 * celular de avisos del dueño (`alertPhone`) recibe el aviso siempre.
 * Best-effort: nunca lanza.
 */
export async function alertTeamByWhatsApp(business: Business, conversation: Conversation, reason: string): Promise<number> {
  try {
    const current = await prisma.conversation.findUnique({ where: { id: conversation.id }, select: { sellerId: true, seller: { select: { phone: true } } } })
    const sellers = current?.sellerId
      ? []
      : await prisma.seller.findMany({
          where: { businessId: business.id, active: true, phone: { not: '' } },
          take: 5,
          select: { name: true, phone: true },
        })
    const recipients = sellers.filter((seller) => seller.phone !== business.alertPhone)
    // Si el dueño es también el vendedor asignado, ya recibió el aviso de la asignación.
    if (business.alertPhone && current?.seller?.phone !== business.alertPhone) recipients.push({ name: business.config.businessName, phone: business.alertPhone })
    if (recipients.length === 0) return 0
    const text =
      `🔔 Un cliente espera que una persona lo atienda: ${conversation.contactName}.\n${reason}\n\n` +
      `Responde desde el panel: ${appUrl()}/panel/${business.id}/conversaciones/${conversation.id}`
    const credentials = decryptCredentials(business.credentials)
    await Promise.all(
      recipients.map(async (seller) => {
        try {
          // Si el vendedor le escribió al número del negocio hace poco va un mensaje normal; si no
          // (lo habitual), Meta exige una plantilla aprobada.
          const recent = await prisma.conversation.findFirst({
            where: { businessId: business.id, channel: 'whatsapp', contactHandle: seller.phone, updatedAt: { gt: new Date(Date.now() - 23 * 60 * 60 * 1000) } },
            select: { id: true },
          })
          if (recent) await sendWhatsAppMessage(seller.phone, text, credentials)
          else await sendTemplateFor(business, 'vendedor', seller.phone, [seller.name, conversation.contactName, reason])
        } catch (error) {
          console.error('[notifications] aviso al vendedor por WhatsApp:', error)
        }
      }),
    )
    return recipients.length
  } catch (error) {
    console.error('[notifications] no se pudo avisar por WhatsApp:', error)
    return 0
  }
}

/**
 * Avisa que se agotó el cupo mensual de respuestas del agente. Es de las pocas
 * notificaciones que el dueño tiene que ver sí o sí: el agente dejó de
 * contestar y sus clientes están esperando.
 */
export async function notifyQuotaReached(business: Business, usage: AgentUsage): Promise<void> {
  await emailOwners(
    business.id,
    quotaReachedEmail(business.config.businessName, usage, `${appUrl()}/account`),
  )
}

/** El cliente avisó que transfirió: hay que revisar la cuenta y confirmar en el panel. */
export async function notifyPaymentToReview(
  businessId: string,
  businessName: string,
  contactName: string,
  total: string,
): Promise<void> {
  await emailOwners(businessId, paymentToReviewEmail(businessName, contactName, total, `${appUrl()}/panel/${businessId}/pedidos`))
}

/** Productos que bajaron del mínimo o se agotaron con el último pedido. */
export async function notifyStockAlert(businessId: string, businessName: string, lines: string[]): Promise<void> {
  if (lines.length === 0) return
  // Si falta materia prima, el enlace lleva a reponerla; si no, al catálogo.
  const page = lines.some((l) => l.includes('(materia prima)')) ? 'inventario' : 'pedidos'
  await emailOwners(businessId, stockAlertEmail(businessName, lines, `${appUrl()}/panel/${businessId}/${page}`))
}

export interface OwnerEmail {
  subject: string
  html: string
  text: string
}

export async function emailOwners(businessId: string, { subject, html, text }: OwnerEmail): Promise<void> {
  const owners = await prisma.businessMember.findMany({
    where: { businessId, role: 'OWNER' },
    include: { user: { select: { email: true } } },
  })
  if (owners.length === 0) return

  await Promise.all(
    owners.map((o) =>
      sendEmail({ to: o.user.email, subject, html, text }).catch((error) => {
        console.error('[notifications] no se pudo avisar a', o.user.email, error)
      }),
    ),
  )
}
