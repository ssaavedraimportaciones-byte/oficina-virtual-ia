import { prisma } from './db'
import { setSubscriptionPaused } from './mpPlatform'
import { isPaidPlan } from './plans'
import { history, MAX_PAUSE_DAYS, pauseDaysUsed } from './pausaReglas'

export { MAX_PAUSE_DAYS, pauseDaysUsed }

/**
 * Pausa del plan en temporada baja (lo pidieron negocios de temporada:
 * fotógrafos, florerías, centros de veraneo). En pausa: Mercado Pago no
 * cobra, el plan se conserva para reanudarlo y el agente no contesta solo
 * (a quien escribe le llega un aviso de que una persona le responde).
 *
 * Tope: 3 meses (90 días) de pausa en los últimos 12 meses, para que no se
 * use para pagar solo los meses buenos. Al llegar al tope, el cron la reanuda.
 */

export class PauseError extends Error {}

export async function pausePlan(userId: string, paused: boolean, now: Date = new Date()): Promise<{ paused: boolean; daysLeft: number }> {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new PauseError('No se encontró la cuenta.')
  if (!isPaidPlan(user.plan)) throw new PauseError('Solo se puede pausar un plan contratado.')
  if (!user.mpPreapprovalId) throw new PauseError('Tu plan no se cobra por Mercado Pago: escríbenos y lo pausamos nosotros.')
  const used = pauseDaysUsed(user.planPauseHistory, user.planPausedAt, now)
  if (paused === !!user.planPausedAt) return { paused, daysLeft: Math.max(0, MAX_PAUSE_DAYS - used) }
  if (paused && used >= MAX_PAUSE_DAYS) {
    throw new PauseError('Ya usaste los 3 meses de pausa de los últimos 12 meses. Podrás volver a pausar más adelante.')
  }
  await setSubscriptionPaused(user.mpPreapprovalId, paused)
  const newHistory = paused ? history(user.planPauseHistory) : [...history(user.planPauseHistory), { from: user.planPausedAt!.toISOString(), to: now.toISOString() }]
  await prisma.user.update({
    where: { id: userId },
    data: paused ? { planPausedAt: now } : { planPausedAt: null, planPauseHistory: newHistory },
  })
  return { paused, daysLeft: Math.max(0, MAX_PAUSE_DAYS - pauseDaysUsed(newHistory, paused ? now : null, now)) }
}

/** Cron: reanuda las pausas que llegaron al tope de 3 meses. */
export async function resumeExpiredPauses(now: Date = new Date()): Promise<number> {
  const paused = await prisma.user.findMany({ where: { planPausedAt: { not: null } }, select: { id: true, planPausedAt: true, planPauseHistory: true } })
  let resumed = 0
  for (const u of paused) {
    if (pauseDaysUsed(u.planPauseHistory, u.planPausedAt, now) < MAX_PAUSE_DAYS) continue
    try {
      await pausePlan(u.id, false, now)
      resumed += 1
    } catch (error) {
      console.error('[pausa] no se pudo reanudar', u.id, error)
    }
  }
  return resumed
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
