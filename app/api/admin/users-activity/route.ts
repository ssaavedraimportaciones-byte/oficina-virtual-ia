import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser, isPlatformAdmin } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function GET(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user || !isPlatformAdmin(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
  }

  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  // Una fila por usuario con el conteo y la última sesión (antes se traían todas las sesiones de todos).
  const [allUsers, sessionStats, memberStats] = await Promise.all([
    prisma.user.findMany({ select: { id: true, email: true, role: true, createdAt: true } }),
    prisma.session.groupBy({ by: ['userId'], _count: { _all: true }, _max: { createdAt: true } }),
    prisma.businessMember.groupBy({ by: ['userId'], _count: { _all: true } }),
  ])
  const sessionsByUser = new Map(sessionStats.map((r) => [r.userId, r]))
  const membershipsByUser = new Map(memberStats.map((r) => [r.userId, r._count._all]))

  const users = allUsers.map((u) => {
    const stats = sessionsByUser.get(u.id)
    const lastSession = stats?._max.createdAt ?? undefined
    const sessionCount = stats?._count._all ?? 0
    const lastActivityDays = lastSession
      ? Math.floor((now.getTime() - lastSession.getTime()) / (24 * 60 * 60 * 1000))
      : 999

    const registeredDays = Math.floor(
      (now.getTime() - u.createdAt.getTime()) / (24 * 60 * 60 * 1000),
    )

    const isActive =
      lastActivityDays <= 7 || (sessionCount > 0 && lastActivityDays <= 30)

    return {
      id: u.id,
      email: u.email,
      role: u.role,
      registeredDays,
      lastActivityDays: lastActivityDays === 999 ? 999 : lastActivityDays,
      sessionCount,
      businessCount: membershipsByUser.get(u.id) ?? 0,
      status: isActive ? 'active' : 'inactive',
    }
  })

  return NextResponse.json({ users })
}
