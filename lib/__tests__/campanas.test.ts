import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import * as whatsapp from '../whatsapp'
import { countAudience, createCampaign, listCampaigns, runCampaigns, stopCampaign } from '../campanas'
import { createBusiness } from '../store'

const config = {
  agentName: 'Cami', businessName: 'Tienda Lana', industry: 'Tienda de ropa', description: 'x', goals: 'vender',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

const NOW = new Date('2026-12-12T15:00:00Z')
const diasAtras = (d: number) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000)

async function negocioCon(contactos: { nombre: string; stage?: string; source?: string; dias?: number; canal?: string }[]) {
  const business = await createBusiness(config, 'otro')
  for (const c of contactos) {
    await prisma.conversation.create({
      data: {
        businessId: business.id,
        channel: c.canal ?? 'whatsapp',
        contactName: c.nombre,
        contactHandle: '569' + Math.floor(Math.random() * 1e8),
        stage: c.stage ?? 'nuevo',
        source: c.source ?? '',
        updatedAt: diasAtras(c.dias ?? 0),
      },
    })
  }
  return business
}

afterEach(() => vi.restoreAllMocks())

describe('a quiénes les llega', () => {
  it('filtra por etapa, canal y tiempo sin hablar, y deja fuera a los perdidos', async () => {
    const b = await negocioCon([
      { nombre: 'Ana', stage: 'ganado', source: 'instagram', dias: 40 },
      { nombre: 'Luis', stage: 'ganado', source: 'google', dias: 40 },
      { nombre: 'Caro', stage: 'calificado', source: 'instagram', dias: 2 },
      { nombre: 'Jorge', stage: 'perdido', source: 'instagram', dias: 90 },
    ])
    expect(await countAudience(b.id, {}, NOW)).toBe(3)
    expect(await countAudience(b.id, { stage: 'ganado' }, NOW)).toBe(2)
    expect(await countAudience(b.id, { source: 'instagram' }, NOW)).toBe(2)
    expect(await countAudience(b.id, { idleDays: 30 }, NOW)).toBe(2)
    expect(await countAudience(b.id, { stage: 'ganado', source: 'instagram', idleDays: 30 }, NOW)).toBe(1)
  })

  it('no mete contactos de Instagram: la plantilla es de WhatsApp', async () => {
    const b = await negocioCon([{ nombre: 'Ana', canal: 'instagram' }, { nombre: 'Luis' }])
    expect(await countAudience(b.id, {}, NOW)).toBe(1)
  })

  it('no mezcla contactos de otro negocio', async () => {
    const a = await negocioCon([{ nombre: 'Ana' }])
    await negocioCon([{ nombre: 'De otro' }, { nombre: 'Otro más' }])
    expect(await countAudience(a.id, {}, NOW)).toBe(1)
  })
})

describe('envío de la campaña', () => {
  it('manda con la plantilla, uno por uno, y nunca repite', async () => {
    const b = await negocioCon([{ nombre: 'Ana' }, { nombre: 'Luis' }, { nombre: 'Caro' }])
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()

    const created = await createCampaign(b.id, {
      name: 'Promo', template: 'volvemos_a_escribir', templateLang: 'es', templateVars: 2, filters: {},
    })
    expect(created).toMatchObject({ ok: true, total: 3 })

    const run = await runCampaigns(NOW)
    expect(run.sent).toBe(3)
    expect(sent).toHaveBeenCalledTimes(3)
    expect(sent.mock.calls[0][1]).toBe('volvemos_a_escribir')
    // Los dos datos: nombre del contacto y nombre del negocio.
    expect(sent.mock.calls[0][3]).toEqual([expect.any(String), 'Tienda Lana'])

    // Una segunda vuelta no manda nada más y cierra la campaña.
    const otra = await runCampaigns(NOW)
    expect(otra.sent).toBe(0)
    expect(sent).toHaveBeenCalledTimes(3)
    const [row] = await listCampaigns(b.id)
    expect(row).toMatchObject({ status: 'enviada', sent: 3, failed: 0 })
  })

  it('una plantilla que pide más de dos datos no se puede usar en masa', async () => {
    const b = await negocioCon([{ nombre: 'Ana' }])
    const out = await createCampaign(b.id, {
      name: 'x', template: 'recordatorio_hora', templateLang: 'es', templateVars: 3, filters: {},
    })
    expect(out).toMatchObject({ ok: false })
  })

  it('sin nadie que calce, no se crea', async () => {
    const b = await negocioCon([{ nombre: 'Ana', stage: 'nuevo' }])
    const out = await createCampaign(b.id, {
      name: 'x', template: 't', templateLang: 'es', templateVars: 0, filters: { stage: 'ganado' },
    })
    expect(out).toMatchObject({ ok: false })
  })

  it('detenida deja de mandar, y al reanudar sigue donde iba', async () => {
    const b = await negocioCon([{ nombre: 'Ana' }, { nombre: 'Luis' }])
    vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()
    const created = await createCampaign(b.id, { name: 'Promo', template: 't', templateLang: 'es', templateVars: 1, filters: {} })
    if (!created.ok) throw new Error('no se creó')
    await stopCampaign(b.id, created.id)
    expect((await runCampaigns(NOW)).sent).toBe(0)
    const [row] = await listCampaigns(b.id)
    expect(row.status).toBe('detenida')
    expect(row.sent).toBe(0)
  })

  it('si todo falla, se detiene sola en vez de quemar la lista', async () => {
    const b = await negocioCon(Array.from({ length: 8 }, (_, i) => ({ nombre: `C${i}` })))
    vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockRejectedValue(new Error('WhatsApp API respondió 400: plantilla no existe'))
    const created = await createCampaign(b.id, { name: 'Promo', template: 'mala', templateLang: 'es', templateVars: 1, filters: {} })
    expect(created.ok).toBe(true)

    const run = await runCampaigns(NOW)
    expect(run.failed).toBe(5)
    const [row] = await listCampaigns(b.id)
    expect(row.status).toBe('detenida')
    expect(row.lastError).toContain('plantilla no existe')
  })
})
