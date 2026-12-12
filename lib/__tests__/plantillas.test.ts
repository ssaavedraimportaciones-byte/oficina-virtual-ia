import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import * as whatsapp from '../whatsapp'
import { countVars, loadTemplates, saveTemplate, sendTemplateFor } from '../plantillas'
import { appointmentReminderText, runFollowUps, whenLabel } from '../followUps'
import { createBusiness, getBusiness } from '../store'

const config = {
  agentName: 'Cami', businessName: 'Spa Luna', industry: 'Estética', description: 'x', goals: 'agendar',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

// 15:00 en Santiago (verano, UTC-3).
const NOW = new Date('2026-12-11T18:00:00Z')

async function setup() {
  const b = await createBusiness(config, 'otro')
  await prisma.business.update({
    where: { id: b.id },
    data: { whatsappPhoneNumberId: 'pn-' + b.id.slice(0, 8), whatsappAccessToken: null, appointmentRemindersEnabled: true },
  })
  return (await getBusiness(b.id))!
}

afterEach(() => vi.restoreAllMocks())

describe('plantillas', () => {
  it('cuenta las variables del cuerpo', () => {
    expect(countVars('Hola {{1}}, tu hora de {{2}} es {{3}}')).toBe(3)
    expect(countVars('Sin variables')).toBe(0)
    expect(countVars('Hola {{ 1 }} y {{2}}')).toBe(2)
  })

  it('se guarda y se borra la elección del negocio', async () => {
    const b = await setup()
    await saveTemplate(b.id, 'recordatorio', { name: 'recordatorio_hora', language: 'es', vars: 3 })
    expect((await loadTemplates(b.id)).recordatorio).toEqual({ name: 'recordatorio_hora', language: 'es', vars: 3 })
    await saveTemplate(b.id, 'recordatorio', null)
    expect((await loadTemplates(b.id)).recordatorio).toBeUndefined()
  })

  it('sin plantilla elegida no manda nada y dice por qué', async () => {
    const b = await setup()
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()
    const out = await sendTemplateFor(b, 'recordatorio', '56911111111', ['Ana', 'Corte', 'mañana'])
    expect(out).toMatchObject({ sent: false, reason: 'sin_plantilla' })
    expect(sent).not.toHaveBeenCalled()
  })

  it('no manda una plantilla a la que le faltan datos', async () => {
    const b = await setup()
    await saveTemplate(b.id, 'recordatorio', { name: 'recordatorio_hora', language: 'es', vars: 3 })
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()
    const out = await sendTemplateFor(b, 'recordatorio', '56911111111', ['Ana'])
    expect(out).toMatchObject({ sent: false, reason: 'faltan_datos' })
    expect(sent).not.toHaveBeenCalled()
  })

  it('manda la plantilla con los datos en orden', async () => {
    const b = await setup()
    await saveTemplate(b.id, 'recordatorio', { name: 'recordatorio_hora', language: 'es', vars: 3 })
    const sent = vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()
    const out = await sendTemplateFor(b, 'recordatorio', '56911111111', ['Ana', 'Corte', 'mañana a las 11:00', 'sobra'])
    expect(out).toEqual({ sent: true })
    expect(sent).toHaveBeenCalledWith(
      '56911111111',
      'recordatorio_hora',
      'es',
      ['Ana', 'Corte', 'mañana a las 11:00'],
      expect.anything(),
    )
  })
})

describe('recordatorio de una hora agendada con días de anticipación', () => {
  it('escribe la fecha en palabras', () => {
    expect(whenLabel('2026-12-11T17:30', '2026-12-11')).toBe('hoy a las 17:30')
    expect(whenLabel('2026-12-12T11:00', '2026-12-11')).toBe('mañana a las 11:00')
    expect(whenLabel('2026-12-18T11:00', '2026-12-11')).toBe('el viernes 18 a las 11:00')
    expect(appointmentReminderText({ serviceName: 'Corte', startsAt: '2026-12-12T11:00', professionalName: null }, '2026-12-11')).toContain('Corte mañana a las 11:00')
  })

  it('fuera de las 24 h sale por plantilla, y sin plantilla no sale nada', { timeout: 40000 }, async () => {
    const b = await setup()
    const handle = '5699' + Math.floor(Math.random() * 1e7)
    const conv = await prisma.conversation.create({
      data: { businessId: b.id, channel: 'whatsapp', contactName: 'Ana', contactHandle: handle },
    })
    // El último mensaje del cliente fue hace tres días: la ventana está cerrada.
    await prisma.message.create({
      data: { conversationId: conv.id, sender: 'contact', text: 'agéndame', timestamp: new Date(NOW.getTime() - 72 * 3600 * 1000) },
    })
    await prisma.appointment.create({
      data: {
        businessId: b.id, conversationId: conv.id, serviceName: 'Masaje', contactName: 'Ana',
        contactHandle: handle, startsAt: '2026-12-12T11:00', durationMinutes: 60,
      },
    })
    const libre = vi.spyOn(whatsapp, 'sendWhatsAppMessage').mockResolvedValue()
    const plantilla = vi.spyOn(whatsapp, 'sendWhatsAppTemplate').mockResolvedValue()

    // Sin plantilla elegida: no se manda nada, y no se intenta un mensaje libre
    // (Meta lo rechazaría).
    const sinPlantilla = await runFollowUps(NOW)
    expect(sinPlantilla.appointments).toBe(0)
    expect(plantilla).not.toHaveBeenCalled()
    expect(libre.mock.calls.filter((c) => c[0] === handle)).toHaveLength(0)

    // Con plantilla elegida sí sale, y una sola vez.
    await prisma.appointment.updateMany({ where: { businessId: b.id }, data: { reminderSentAt: null } })
    await saveTemplate(b.id, 'recordatorio', { name: 'recordatorio_hora', language: 'es', vars: 3 })
    const conPlantilla = await runFollowUps(NOW)
    expect(conPlantilla.appointments).toBe(1)
    expect(plantilla).toHaveBeenCalledWith(handle, 'recordatorio_hora', 'es', ['Ana', 'Masaje', 'mañana a las 11:00'], expect.anything())
    await runFollowUps(new Date(NOW.getTime() + 30 * 60 * 1000))
    expect(plantilla).toHaveBeenCalledTimes(1)
  })
})
