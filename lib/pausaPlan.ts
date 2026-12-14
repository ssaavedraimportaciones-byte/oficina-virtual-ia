import { prisma } from './db'
import { setSubscriptionPaused } from './mpPlatform'
import { isPaidPlan } from './plans'

/**
 * Pausa del plan en temporada baja (lo pidieron negocios de temporada:
 * fotógrafos, florerías, centros de veraneo). En pausa: Mercado Pago no
 * cobra, el plan se conserva para reanudarlo y el agente no contesta solo
 * (a quien escribe le llega un aviso de que una persona le responde).
 */

export class PauseError extends Error {}

export async function pausePlan(userId: string, paused: boolean): Promise<{ paused: boolean }> {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new PauseError('No se encontró la cuenta.')
  if (!isPaidPlan(user.plan)) throw new PauseError('Solo se puede pausar un plan contratado.')
  if (!user.mpPreapprovalId) throw new PauseError('Tu plan no se cobra por Mercado Pago: escríbenos y lo pausamos nosotros.')
  if (paused === !!user.planPausedAt) return { paused }
  await setSubscriptionPaused(user.mpPreapprovalId, paused)
  await prisma.user.update({ where: { id: userId }, data: { planPausedAt: paused ? new Date() : null } })
  return { paused }
}

/**
 * ¿El agente de este negocio está en pausa? Sí cuando todos sus dueños con plan
 * pago lo pausaron (si un socio sigue pagando, el agente sigue atendiendo).
 */
export async function isBusinessPaused(businessId: string): Promise<boolean> {
  const owners = await prisma.businessMember.findMany({
    where: { businessId, role: 'OWNER' },
    select: { user: { select: { plan: true, planPausedAt: true } } },
  })
  const paying = owners.filter((o) => isPaidPlan(o.user.plan))
  return paying.length > 0 && paying.every((o) => o.user.planPausedAt)
}

/** Lo que recibe quien escribe mientras el plan está en pausa (una vez al día por conversación). */
export const PAUSED_REPLY = 'Gracias por escribirnos. En este momento no estamos respondiendo de forma automática; una persona del equipo te va a contestar apenas pueda.'
