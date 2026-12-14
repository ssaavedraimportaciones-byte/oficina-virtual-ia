/** Tope de pausas del plan: 90 días en los últimos 12 meses. Sin dependencias (lo usa también auth). */

export const MAX_PAUSE_DAYS = 90
const DAY = 86_400_000
const YEAR = 365 * DAY

type Interval = { from: string; to: string }

export function history(raw: unknown): Interval[] {
  return Array.isArray(raw) ? (raw as Interval[]).filter((i) => i && typeof i.from === 'string' && typeof i.to === 'string') : []
}

/** Días de pausa usados en los últimos 12 meses, contando la pausa en curso. */
export function pauseDaysUsed(raw: unknown, current: Date | null, now: Date = new Date()): number {
  const windowStart = now.getTime() - YEAR
  const spans = history(raw).map((i) => [new Date(i.from).getTime(), new Date(i.to).getTime()] as const)
  if (current) spans.push([current.getTime(), now.getTime()])
  const ms = spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, now.getTime()) - Math.max(a, windowStart)), 0)
  return Math.floor(ms / DAY)
}

