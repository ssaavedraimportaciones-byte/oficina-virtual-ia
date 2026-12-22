import { createServer } from 'http'
import type { AddressInfo } from 'net'
import { fetch } from 'undici'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { publicLookup, publicOnlyAgent } from '../ssrf'

const server = createServer((_req, res) => res.end('secreto interno'))
beforeAll(() => new Promise<void>((r) => server.listen(0, '127.0.0.1', r)))
afterAll(() => void server.close())

describe('conexión solo a direcciones públicas', () => {
  it('se niega al conectar aunque el dominio haya pasado la revisión previa (DNS rebinding)', async () => {
    const { port } = server.address() as AddressInfo
    // Control: sin el agente, el servidor interno sí responde
    expect(await (await fetch(`http://localhost:${port}/`)).text()).toBe('secreto interno')
    await expect(fetch(`http://localhost:${port}/`, { dispatcher: publicOnlyAgent })).rejects.toMatchObject({
      cause: { message: 'No se pueden importar direcciones internas.' },
    })
  })

  it('un dominio interno nunca entrega dirección', async () => {
    const error = await new Promise((resolve) => publicLookup('localhost', {}, (e) => resolve(e)))
    expect(error).toBeInstanceOf(Error)
  })
})
