import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  createSession,
  ensureBootstrapAdmin,
  SESSION_COOKIE,
  verifyPassword,
  verifyUserTotpCode,
} from '@/lib/auth'
import { prisma } from '@/lib/db'
import { readJson } from '@/lib/http'
import { clientIp, rateLimit, resetRateLimit } from '@/lib/rateLimit'

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  totpCode: z.string().optional(),
})

/** Ventana de fuerza bruta: 8 intentos cada 15 minutos por IP, 12 por cuenta y 5 códigos TOTP por cuenta. */
const MAX_ATTEMPTS = 8
const MAX_ATTEMPTS_PER_ACCOUNT = 12
const MAX_TOTP_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000

const tooMany = (retryAfterSeconds: number) =>
  NextResponse.json(
    { error: 'Demasiados intentos. Prueba de nuevo en unos minutos.' },
    { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
  )

export async function POST(request: NextRequest) {
  const body = await readJson(request)
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Email y contraseña requeridos' }, { status: 400 })
  }

  const { email, password } = parsed.data
  const normalizedEmail = email.toLowerCase().trim()
  const key = `login:${clientIp(request.headers)}`
  // Además del tope por IP: un ataque repartido en muchas IPs contra una misma cuenta también se frena.
  const accountKey = `login-user:${normalizedEmail}`

  const limit = await rateLimit(key, MAX_ATTEMPTS, WINDOW_MS)
  if (!limit.allowed) return tooMany(limit.retryAfterSeconds)
  const accountLimit = await rateLimit(accountKey, MAX_ATTEMPTS_PER_ACCOUNT, WINDOW_MS)
  if (!accountLimit.allowed) return tooMany(accountLimit.retryAfterSeconds)

  let user = await prisma.user.findUnique({ where: { email: normalizedEmail } })
  if (!user) {
    // Primer deploy: si la tabla de usuarios está vacía se crea el administrador de plataforma. Solo se intenta
    // cuando el correo no existe, así el login normal no paga una consulta extra.
    await ensureBootstrapAdmin()
    user = await prisma.user.findUnique({ where: { email: normalizedEmail } })
  }

  // El mismo mensaje genérico tanto si el email no existe como si la
  // contraseña está mal: no le confirma a un atacante qué emails son válidos.
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return NextResponse.json({ error: 'Email o contraseña incorrectos' }, { status: 401 })
  }

  if (user.totpEnabledAt) {
    if (!parsed.data.totpCode) {
      // Contraseña ya validada, falta el segundo factor: el frontend
      // reenvía el mismo form con el código. Sin sesión todavía.
      return NextResponse.json({ requiresTotp: true })
    }
    // El código tiene 6 dígitos: sin un tope por cuenta, alguien con la contraseña lo adivina por fuerza bruta.
    const totpKey = `totp:${user.id}`
    const totpLimit = await rateLimit(totpKey, MAX_TOTP_ATTEMPTS, WINDOW_MS)
    if (!totpLimit.allowed) return tooMany(totpLimit.retryAfterSeconds)
    if (!(await verifyUserTotpCode(user.id, parsed.data.totpCode))) {
      return NextResponse.json({ error: 'Código incorrecto', requiresTotp: true }, { status: 401 })
    }
    await resetRateLimit(totpKey)
  }

  await resetRateLimit(key)
  await resetRateLimit(accountKey)

  const token = await createSession(user.id, {
    ipAddress: clientIp(request.headers),
    userAgent: request.headers.get('user-agent'),
  })

  const response = NextResponse.json({ ok: true })
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
  return response
}
