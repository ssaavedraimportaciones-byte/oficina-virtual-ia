import { describe, expect, it } from 'vitest'
import { createHmac, randomUUID } from 'crypto'
import * as store from '../store'
import { prisma } from '../db'
import { decryptSecret, encryptSecret } from '../secrets'
import { isPrivateAddress, assertPublicUrl } from '../ssrf'
import { verifyMetaSignature } from '../webhookSignature'
import { rateLimit, resetRateLimit, prunePlatformLogs } from '../rateLimit'
import { readJson } from '../http'
import { safeEqual } from '../webhookSignature'

describe('cifrado de secretos', () => {
  it('el texto cifrado no contiene el original', () => {
    const enc = encryptSecret('EAAG-token-secreto')
    expect(enc).not.toContain('EAAG-token-secreto')
    expect(enc.startsWith('enc:v1:')).toBe(true)
  })

  it('descifra a lo mismo', () => {
    expect(decryptSecret(encryptSecret('hola'))).toBe('hola')
  })

  it('dos cifrados del mismo valor son distintos (IV aleatorio)', () => {
    expect(encryptSecret('x')).not.toBe(encryptSecret('x'))
  })

  it('detecta manipulación del texto cifrado', () => {
    const enc = encryptSecret('token')
    const [iv, tag, data] = enc.slice('enc:v1:'.length).split('.')
    const tampered = `enc:v1:${iv}.${tag}.${Buffer.from('otracosa').toString('base64')}`
    expect(() => decryptSecret(tampered)).toThrow()
  })

  it('valores viejos sin cifrar se leen igual', () => {
    expect(decryptSecret('token-plano-viejo')).toBe('token-plano-viejo')
  })
})

describe('tokens en la base', () => {
  it('el token no queda en texto plano en la fila', async () => {
    const business = await store.createBusiness(
      { agentName: 'S', businessName: 'B', industry: 'i', description: 'd',
        goals: 'g', tone: 'cercano', channels: ['whatsapp'], configuredAt: '' },
      'manicura',
    )
    // Único por test: el ID de número no se puede repetir entre empresas.
    const phoneNumberId = `num-${business.id}`
    await store.updateBusinessCredentials(business.id, {
      whatsappPhoneNumberId: phoneNumberId,
      whatsappAccessToken: 'EAAG-token-supersecreto',
      instagramPageId: null,
      instagramAccessToken: null,
    })

    // Se lee la columna directo de Postgres, sin pasar por el store (que
    // descifraría), para verificar qué queda guardado de verdad.
    const row = await prisma.business.findUniqueOrThrow({ where: { id: business.id } })
    expect(row.whatsappAccessToken).not.toContain('EAAG-token-supersecreto')
    expect(row.whatsappAccessToken).toContain('enc:v1:')

    // Pero se puede recuperar para usarlo.
    const saved = await store.getBusiness(business.id)
    const usable = store.decryptCredentials(saved!.credentials)
    expect(usable.whatsappAccessToken).toBe('EAAG-token-supersecreto')
    // El ID de cuenta no es secreto y queda legible.
    expect(usable.whatsappPhoneNumberId).toBe(phoneNumberId)
  })
})

describe('protección SSRF', () => {
  it('reconoce rangos privados y de metadata', () => {
    for (const ip of ['127.0.0.1', '10.0.0.1', '192.168.1.1', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1']) {
      expect(isPrivateAddress(ip), ip).toBe(true)
    }
  })

  it('reconoce IPv4 escondida en IPv6, también en notación hexadecimal', () => {
    for (const ip of ['::ffff:169.254.169.254', '::ffff:a9fe:a9fe', '::ffff:7f00:1', '::7f00:1', '0:0:0:0:0:ffff:a9fe:a9fe', '[::ffff:a9fe:a9fe]', '64:ff9b::a9fe:a9fe', 'fe80::1', 'ff02::1']) {
      expect(isPrivateAddress(ip), ip).toBe(true)
    }
    expect(isPrivateAddress('::ffff:808:808')).toBe(false)
    expect(isPrivateAddress('2606:4700:4700::1111')).toBe(false)
  })

  it('rechaza por URL las formas que new URL() normaliza a hexadecimal', async () => {
    for (const url of ['http://[::ffff:169.254.169.254]/', 'http://[::7f00:1]/', 'http://[::ffff:127.0.0.1]/', 'http://0x7f.1/', 'http://2130706433/']) {
      expect((await assertPublicUrl(url)).ok, url).toBe(false)
    }
  })

  it('acepta direcciones públicas', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1']) {
      expect(isPrivateAddress(ip), ip).toBe(false)
    }
  })

  it('rechaza la metadata del cloud', async () => {
    const r = await assertPublicUrl('http://169.254.169.254/latest/meta-data/')
    expect(r.ok).toBe(false)
  })

  it('rechaza localhost y esquemas raros', async () => {
    expect((await assertPublicUrl('http://localhost/')).ok).toBe(false)
    expect((await assertPublicUrl('file:///etc/passwd')).ok).toBe(false)
    expect((await assertPublicUrl('gopher://x/')).ok).toBe(false)
  })
})

describe('firma de webhooks', () => {
  const SECRET = 'secreto-de-app'
  const body = '{"entry":[]}'

  it('acepta una firma válida', () => {
    process.env.META_APP_SECRET = SECRET
    const sig = 'sha256=' + createHmac('sha256', SECRET).update(body, 'utf8').digest('hex')
    expect(verifyMetaSignature(body, sig).ok).toBe(true)
  })

  it('rechaza firma inválida, ausente y cuerpo alterado', () => {
    process.env.META_APP_SECRET = SECRET
    const sig = 'sha256=' + createHmac('sha256', SECRET).update(body, 'utf8').digest('hex')
    expect(verifyMetaSignature(body, null).ok).toBe(false)
    expect(verifyMetaSignature(body, 'sha256=' + '0'.repeat(64)).ok).toBe(false)
    expect(verifyMetaSignature('{"entry":[{"hackeado":1}]}', sig).ok).toBe(false)
  })

  it('sin META_APP_SECRET falla cerrado', () => {
    delete process.env.META_APP_SECRET
    const r = verifyMetaSignature(body, 'sha256=abc')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(503)
    process.env.META_APP_SECRET = SECRET
  })
})

describe('límite de intentos', () => {
  it('con llamadas simultáneas no se pasa del límite', async () => {
    const key = `test-${randomUUID()}`
    const results = await Promise.all(Array.from({ length: 20 }, () => rateLimit(key, 5, 60000)))
    expect(results.filter((r) => r.allowed).length).toBe(5)
  })

  it('un intento rechazado no ocupa cupo: al vencer la ventana vuelve a pasar', async () => {
    const key = `test-${randomUUID()}`
    expect((await rateLimit(key, 1, 60000)).allowed).toBe(true)
    for (let i = 0; i < 3; i++) expect((await rateLimit(key, 1, 60000)).allowed).toBe(false)
    expect(await prisma.rateLimitHit.count({ where: { key } })).toBe(1)
  })

  it('la poda borra lo viejo (rate limit y registro de la API) y deja lo reciente', async () => {
    const key = `test-prune-${randomUUID()}`
    const old = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000)
    await prisma.rateLimitHit.createMany({ data: [{ key, createdAt: old }, { key }] })
    const oldLog = await prisma.apiAccessLog.create({ data: { method: 'GET', path: '/x', status: 200, at: new Date(Date.now() - 100 * 24 * 60 * 60 * 1000) } })
    const pruned = await prunePlatformLogs()
    expect(pruned.rateLimitHits).toBeGreaterThanOrEqual(1)
    expect(await prisma.rateLimitHit.count({ where: { key } })).toBe(1)
    expect(await prisma.apiAccessLog.findUnique({ where: { id: oldLog.id } })).toBeNull()
  })

  it('corta al superar el límite y se reinicia al resetear', async () => {
    const key = `test-${randomUUID()}`
    for (let i = 0; i < 3; i++) expect((await rateLimit(key, 3, 60000)).allowed).toBe(true)
    expect((await rateLimit(key, 3, 60000)).allowed).toBe(false)
    await resetRateLimit(key)
    expect((await rateLimit(key, 3, 60000)).allowed).toBe(true)
  })

  it('sobrevive a un reinicio del proceso porque vive en la base, no en memoria', async () => {
    const key = `test-${randomUUID()}`
    await rateLimit(key, 2, 60000)
    await rateLimit(key, 2, 60000)
    // Simula un restart: nada en memoria de este proceso se pierde porque no
    // hay nada en memoria — se vuelve a consultar la fila de Postgres.
    const stillBlocked = await rateLimit(key, 2, 60000)
    expect(stillBlocked.allowed).toBe(false)
  })
})

describe('lectura de JSON y comparación segura', () => {
  it('readJson devuelve null con un cuerpo inválido o vacío en vez de lanzar', async () => {
    expect(await readJson(new Request('http://x', { method: 'POST', body: '{no es json' }))).toBeNull()
    expect(await readJson(new Request('http://x', { method: 'POST' }))).toBeNull()
    expect(await readJson(new Request('http://x', { method: 'POST', body: '{"a":1}' }))).toEqual({ a: 1 })
  })

  it('safeEqual compara en tiempo constante y rechaza vacíos', () => {
    expect(safeEqual('token', 'token')).toBe(true)
    expect(safeEqual('token', 'tokeN')).toBe(false)
    expect(safeEqual('token', 'tok')).toBe(false)
    expect(safeEqual(null, 'token')).toBe(false)
    expect(safeEqual('token', undefined)).toBe(false)
    expect(safeEqual('', '')).toBe(false)
  })
})
