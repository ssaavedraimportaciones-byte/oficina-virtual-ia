import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { runAgentTool } from '../agentTools'
import * as store from '../store'
import type { Business } from '../types'

let business: Business
let team: Business
let shop: Business

function nextMonday(): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7 || 7))
  return d.toISOString().slice(0, 10)
}
const MONDAY = nextMonday()

// La app usa un pool de 1 conexión por proceso, así que dentro de un mismo proceso las transacciones ya se
// ordenan solas. La carrera real ocurre entre instancias del servidor (varias funciones de Vercel contra la misma
// base): cada "instancia" acá es un grafo de módulos nuevo con su propio cliente y su propia conexión.
type Instance = { run: typeof runAgentTool; close: () => Promise<void> }
const opened: Instance[] = []
async function instance(): Promise<Instance> {
  const g = globalThis as { prisma?: unknown }
  const saved = g.prisma
  g.prisma = undefined
  vi.resetModules()
  const [tools, db] = await Promise.all([import('../agentTools'), import('../db')])
  g.prisma = saved
  const inst = { run: tools.runAgentTool, close: () => db.prisma.$disconnect() }
  opened.push(inst)
  return inst
}
afterAll(async () => {
  await Promise.all(opened.map((i) => i.close()))
})

const config = (name: string) => ({
  agentName: 'Bella', businessName: name, industry: 'Manicura',
  description: 'x', goals: 'y', tone: 'cercano' as const, channels: ['whatsapp' as const],
  configuredAt: new Date().toISOString(),
})

const chat = (b: Business, handle: string, channel: 'whatsapp' | 'simulador' = 'whatsapp') =>
  store.createConversation({ businessId: b.id, channel, contactName: handle, contactHandle: handle })

beforeAll(async () => {
  business = await store.createBusiness(config('Concurrencia Sola'), 'manicura')
  await store.addService({ businessId: business.id, name: 'Corte', durationMinutes: 60, price: '$8000' })

  team = await store.createBusiness(config('Concurrencia Equipo'), 'manicura')
  await store.addService({ businessId: team.id, name: 'Corte', durationMinutes: 60, price: '$8000' })
  await store.addProfessional(team.id, 'Carla')
  await store.addProfessional(team.id, 'Diego')

  shop = await store.createBusiness(config('Concurrencia Tienda'), 'manicura')
  await store.addProduct({ businessId: shop.id, name: 'Esmalte rojo', price: 3000, stock: 5 })
})

describe('reserva sin carreras', () => {
  it('ocho clientes en 4 instancias distintas piden la misma hora a la vez: solo uno la consigue', async () => {
    const instances = await Promise.all(Array.from({ length: 4 }, () => instance()))
    const convs = await Promise.all(Array.from({ length: 8 }, (_, i) => chat(business, `5691111${String(i).padStart(4, '0')}`)))
    const outs = await Promise.all(
      convs.map((conversation, i) =>
        instances[i % 4].run({ business, conversation }, 'agendar_turno', {
          servicio: 'Corte', fecha: MONDAY, hora: '11:00', nombre_cliente: `Cliente ${i}`,
        }),
      ),
    )
    expect(outs.filter((o) => o.startsWith('Hora agendada'))).toHaveLength(1)
    expect(outs.filter((o) => o.includes('No se pudo reservar'))).toHaveLength(7)
    expect(await store.listAppointments(business.id)).toHaveLength(1)
  })

  it('con equipo de 2 (instancias distintas): la misma hora a la vez la toman dos personas distintas y el tercero queda fuera', async () => {
    const instances = await Promise.all(Array.from({ length: 3 }, () => instance()))
    const convs = await Promise.all([chat(team, '56922220001'), chat(team, '56922220002'), chat(team, '56922220003')])
    const outs = await Promise.all(
      convs.map((conversation, i) =>
        instances[i].run({ business: team, conversation }, 'agendar_turno', {
          servicio: 'Corte', fecha: MONDAY, hora: '12:00', nombre_cliente: `Cliente ${i}`,
        }),
      ),
    )
    expect(outs.filter((o) => o.startsWith('Hora agendada'))).toHaveLength(2)
    expect(outs.filter((o) => o.includes('No se pudo reservar'))).toHaveLength(1)
    const appts = await store.listAppointments(team.id)
    expect(new Set(appts.map((a) => a.professionalName))).toEqual(new Set(['Carla', 'Diego']))
  })

  it('listAppointments con `from` omite las citas pasadas', async () => {
    const c = await chat(business, '56911110009')
    await store.addAppointment({
      businessId: business.id, conversationId: c.id, serviceId: null, serviceName: 'Corte',
      contactName: 'Vieja', contactHandle: '56911110009', startsAt: '2020-01-06T10:00', durationMinutes: 60,
    })
    const all = await store.listAppointments(business.id)
    const upcoming = await store.listAppointments(business.id, { from: MONDAY })
    expect(all.some((a) => a.contactName === 'Vieja')).toBe(true)
    expect(upcoming.some((a) => a.contactName === 'Vieja')).toBe(false)
  })
})

describe('pedido duplicado', () => {
  const items = [{ producto: 'Esmalte rojo', cantidad: 2 }]

  it('cuatro crear_pedido idénticos a la vez: un solo pedido y el stock se descuenta una vez', async () => {
    const conversation = await chat(shop, '56933330001')
    const ctx = { business: shop, conversation }
    const instances = await Promise.all(Array.from({ length: 4 }, () => instance()))
    const outs = await Promise.all(instances.map((i) => i.run(ctx, 'crear_pedido', { items, nombre_cliente: 'Luz' })))
    expect(outs.filter((o) => o.startsWith('Pedido registrado'))).toHaveLength(1)
    expect(outs.filter((o) => o.includes('ya quedó registrado'))).toHaveLength(3)
    expect(await store.listOrders(shop.id)).toHaveLength(1)
    const product = (await store.listProducts(shop.id))[0]
    expect(product.stock).toBe(3)
  })

  it('el mismo pedido otra vez, un momento después, también se rechaza', async () => {
    const conversation = (await store.listOrders(shop.id))[0].conversationId!
    const conv = await store.getConversation(conversation)
    const out = await runAgentTool({ business: shop, conversation: conv! }, 'crear_pedido', { items, nombre_cliente: 'Luz' })
    expect(out).toContain('ya quedó registrado')
    expect(await store.listOrders(shop.id)).toHaveLength(1)
  })

  it('un pedido distinto en la misma conversación sí entra', async () => {
    const conversation = (await store.listOrders(shop.id))[0].conversationId!
    const conv = await store.getConversation(conversation)
    const out = await runAgentTool({ business: shop, conversation: conv! }, 'crear_pedido', {
      items: [{ producto: 'Esmalte rojo', cantidad: 1 }], nombre_cliente: 'Luz',
    })
    expect(out).toContain('Pedido registrado')
    expect(await store.listOrders(shop.id)).toHaveLength(2)
  })
})

// Prueba determinista del candado: otra conexión lo mantiene tomado y la operación tiene que esperar a que lo suelte.
async function holdingLock(key: string, during: () => Promise<{ finished: () => boolean; result: Promise<string> }>) {
  const holder = new Client({ connectionString: process.env.DATABASE_URL })
  await holder.connect()
  await holder.query('BEGIN')
  await holder.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key])
  try {
    const op = await during()
    await new Promise((resolve) => setTimeout(resolve, 600))
    const finishedWhileLocked = op.finished()
    await holder.query('COMMIT')
    return { finishedWhileLocked, out: await op.result }
  } finally {
    await holder.end().catch(() => {})
  }
}

describe('el candado se toma de verdad', () => {
  it('agendar_turno espera mientras otra conexión tiene el candado del negocio', async () => {
    const conversation = await chat(business, '56944440001')
    const { finishedWhileLocked, out } = await holdingLock(`zv-appt:${business.id}`, async () => {
      let done = false
      const result = runAgentTool({ business, conversation }, 'agendar_turno', {
        servicio: 'Corte', fecha: MONDAY, hora: '17:00', nombre_cliente: 'Espera',
      }).then((r) => ((done = true), r))
      return { finished: () => done, result }
    })
    expect(finishedWhileLocked).toBe(false)
    expect(out).toContain('Hora agendada')
  })

  it('crear_pedido espera mientras otra conexión tiene el candado de la conversación', async () => {
    const conversation = await chat(shop, '56944440002')
    const { finishedWhileLocked, out } = await holdingLock(`zv-order:${conversation.id}`, async () => {
      let done = false
      const result = runAgentTool({ business: shop, conversation }, 'crear_pedido', {
        items: [{ producto: 'Esmalte rojo', cantidad: 1 }], nombre_cliente: 'Espera',
      }).then((r) => ((done = true), r))
      return { finished: () => done, result }
    })
    expect(finishedWhileLocked).toBe(false)
    expect(out).toContain('Pedido registrado')
  })
})

describe('modo simulación (simulador del panel)', () => {
  it('agendar_turno valida y responde igual, pero no guarda la cita', async () => {
    const sim = await chat(business, 'sim-1', 'simulador')
    const out = await runAgentTool({ business, conversation: sim, simulation: true }, 'agendar_turno', {
      servicio: 'Corte', fecha: MONDAY, hora: '15:00', nombre_cliente: 'Prueba',
    })
    expect(out).toContain('Hora agendada')
    expect(out).toContain('prueba')
    expect((await store.listAppointments(business.id)).some((a) => a.contactName === 'Prueba')).toBe(false)
  })

  it('en simulación también se rechaza una hora ocupada', async () => {
    const sim = await chat(business, 'sim-2', 'simulador')
    const out = await runAgentTool({ business, conversation: sim, simulation: true }, 'agendar_turno', {
      servicio: 'Corte', fecha: MONDAY, hora: '11:00', nombre_cliente: 'Prueba',
    })
    expect(out).toContain('No se pudo reservar')
  })

  it('crear_pedido no crea el pedido ni toca el stock', async () => {
    const before = (await store.listProducts(shop.id))[0].stock
    const ordersBefore = (await store.listOrders(shop.id)).length
    const sim = await chat(shop, 'sim-3', 'simulador')
    const out = await runAgentTool({ business: shop, conversation: sim, simulation: true }, 'crear_pedido', {
      items: [{ producto: 'Esmalte rojo', cantidad: 1 }], nombre_cliente: 'Prueba',
    })
    expect(out).toContain('Pedido registrado')
    expect(out).toContain('prueba')
    expect((await store.listProducts(shop.id))[0].stock).toBe(before)
    expect(await store.listOrders(shop.id)).toHaveLength(ordersBefore)
  })

  it('crear_pedido en simulación igual avisa si no hay stock suficiente', async () => {
    const sim = await chat(shop, 'sim-4', 'simulador')
    const out = await runAgentTool({ business: shop, conversation: sim, simulation: true }, 'crear_pedido', {
      items: [{ producto: 'Esmalte rojo', cantidad: 99 }], nombre_cliente: 'Prueba',
    })
    expect(out).toContain('No se pudo registrar el pedido')
  })

  it('sin el flag, una conversación del canal simulador opera de verdad', async () => {
    const sim = await chat(business, 'sim-5', 'simulador')
    const out = await runAgentTool({ business, conversation: sim }, 'agendar_turno', {
      servicio: 'Corte', fecha: MONDAY, hora: '16:00', nombre_cliente: 'Real',
    })
    expect(out).toContain('Hora agendada')
    expect(out).not.toContain('prueba')
    expect((await store.listAppointments(business.id)).some((a) => a.contactName === 'Real')).toBe(true)
  })

  it('con el flag, aunque el canal sea WhatsApp, no guarda nada', async () => {
    const real = await chat(business, '56911110050')
    const out = await runAgentTool({ business, conversation: real, simulation: true }, 'agendar_turno', {
      servicio: 'Corte', fecha: MONDAY, hora: '14:00', nombre_cliente: 'Fantasma',
    })
    expect(out).toContain('prueba')
    expect((await store.listAppointments(business.id)).some((a) => a.contactName === 'Fantasma')).toBe(false)
  })
})
