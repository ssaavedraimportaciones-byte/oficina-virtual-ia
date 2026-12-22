import { describe, expect, it } from 'vitest'
import { randomUUID } from 'crypto'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/auth/login/route'
import { createUser } from '../auth'
import { resetRateLimit } from '../rateLimit'

function login(body: unknown, ip: string) {
  return POST(
    new NextRequest('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

describe('login: límites por cuenta', () => {
  it('un JSON inválido responde 400, no 500', async () => {
    const res = await login('{esto no es json', '203.0.113.1')
    expect(res.status).toBe(400)
  })

  it('un ataque repartido en muchas IPs contra una cuenta se frena por correo', async () => {
    const email = `test-${randomUUID()}@agentsapp.test`
    await createUser({ email, password: 'correcta-123', role: 'USER' })
    let blockedAt = -1
    for (let i = 0; i < 20; i += 1) {
      const res = await login({ email, password: 'mala' }, `198.51.100.${i + 10}`)
      if (res.status === 429) {
        blockedAt = i
        break
      }
      expect(res.status).toBe(401)
    }
    expect(blockedAt).toBe(12)
    // Con la contraseña correcta, mientras dure el bloqueo, tampoco entra.
    expect((await login({ email, password: 'correcta-123' }, '198.51.100.99')).status).toBe(429)
    await resetRateLimit(`login-user:${email}`)
    expect((await login({ email, password: 'correcta-123' }, '198.51.100.98')).status).toBe(200)
  })
})
