import { prisma } from './db'

/**
 * Límite por ventana de tiempo, respaldado en Postgres: sobrevive a un restart del servidor y es compartido
 * entre todas las instancias. Cada intento es una fila. Se inserta primero y se cuenta después: así, dos
 * llamadas simultáneas no pueden pasarse del límite (antes se contaba y luego se
 * insertaba, y en concurrencia las dos veían "hay lugar"); el intento vale según su puesto en la ventana. Un intento
 * rechazado no ocupa cupo (se borra).
 * Las filas viejas se podan al azar y desde el cron (`prunePlatformLogs`), no en cada llamada.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = new Date()
  const windowStart = new Date(now.getTime() - windowMs)

  const hit = await prisma.rateLimitHit.create({ data: { key } })
  // Puesto de este intento en la ventana (los anteriores a él, él incluido): con llamadas simultáneas cada una
  // tiene un puesto distinto y pasan exactamente las primeras `limit`, en vez de rechazarse todas entre sí.
  const rank = await prisma.rateLimitHit.count({
    where: {
      key,
      createdAt: { gte: windowStart },
      OR: [{ createdAt: { lt: hit.createdAt } }, { createdAt: hit.createdAt, id: { lte: hit.id } }],
    },
  })

  if (rank > limit) {
    await prisma.rateLimitHit.delete({ where: { id: hit.id } }).catch(() => {})
    const oldest = await prisma.rateLimitHit.findFirst({
      where: { key, createdAt: { gte: windowStart } },
      orderBy: { createdAt: 'asc' },
    })
    const resetAt = oldest ? oldest.createdAt.getTime() + windowMs : now.getTime() + windowMs
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now.getTime()) / 1000)),
    }
  }

  if (Math.random() < 0.05) {
    await prisma.rateLimitHit.deleteMany({ where: { key, createdAt: { lt: windowStart } } }).catch(() => {})
  }
  return { allowed: true, retryAfterSeconds: 0 }
}

/**
 * Poda de las tablas que solo crecen: intentos de rate limit de claves que no se vuelven a usar y el registro de
 * accesos de la API. Lo llama el cron. Las ventanas más largas que usa la app son de 32 días: se conserva el doble.
 */
export async function prunePlatformLogs(now = new Date()): Promise<{ rateLimitHits: number; apiAccessLogs: number }> {
  const hitsBefore = new Date(now.getTime() - 65 * 24 * 60 * 60 * 1000)
  const logsBefore = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
  const [hits, logs] = await Promise.all([
    prisma.rateLimitHit.deleteMany({ where: { createdAt: { lt: hitsBefore } } }),
    prisma.apiAccessLog.deleteMany({ where: { at: { lt: logsBefore } } }),
  ])
  return { rateLimitHits: hits.count, apiAccessLogs: logs.count }
}

/** Se llama después de un login exitoso, para no castigar a quien se equivocó antes de acertar. */
export async function resetRateLimit(key: string): Promise<void> {
  await prisma.rateLimitHit.deleteMany({ where: { key } })
}

/** IP del cliente detrás de un proxy o CDN. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return headers.get('x-real-ip') ?? 'desconocida'
}
