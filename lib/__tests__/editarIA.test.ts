import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../db'
import * as llm from '../llm'
import type { LlmProvider } from '../llm'
import { applyEdit, parseProposal, proposeEdit } from '../editarIA'
import { addKnowledgeEntry, createBusiness, getBusiness, listKnowledge } from '../store'
import type { KnowledgeEntry } from '../types'

const config = {
  agentName: 'Feña', businessName: 'Uñas Bella', industry: 'Manicura', description: 'x', goals: 'agendar',
  tone: 'cercano' as const, channels: ['whatsapp' as const], configuredAt: '',
}

function fakeLlm(response: string) {
  const provider: LlmProvider = {
    id: 'anthropic',
    model: 'fake',
    async complete() {
      return { text: response, toolCalls: [] }
    },
    describeError: () => 'error',
  }
  vi.spyOn(llm, 'getProvider').mockReturnValue(provider)
}

const k = (id: string, title: string, content: string): KnowledgeEntry =>
  ({ id, businessId: 'b', title, content, sourceType: 'manual', sourceUrl: null, updatedAt: '' })

afterEach(() => vi.restoreAllMocks())

describe('leer la propuesta del modelo', () => {
  it('crea una ficha nueva', () => {
    const out = parseProposal('{"action":"crear","entryId":null,"title":"Delivery","after":"No hacemos delivery los domingos.","summary":"x"}', [])
    expect(out).toMatchObject({ action: 'crear', title: 'Delivery', after: 'No hacemos delivery los domingos.' })
  })

  it('edita una ficha que existe y trae el antes', () => {
    const knowledge = [k('e1', 'Precios', 'Corte de dama $10.000.')]
    const out = parseProposal('{"action":"editar","entryId":"e1","title":"Precios","after":"Corte de dama $12.000.","summary":"Subió el precio"}', knowledge)
    expect(out).toMatchObject({ action: 'editar', entryId: 'e1', before: 'Corte de dama $10.000.', after: 'Corte de dama $12.000.' })
  })

  it('si dice editar pero el id no existe, lo trata como ficha nueva (no pisa otra)', () => {
    const out = parseProposal('{"action":"editar","entryId":"fantasma","title":"X","after":"dato","summary":""}', [k('e1', 'A', 'a')])
    expect(out).toMatchObject({ action: 'crear', entryId: null })
  })

  it('descarta respuestas sin contenido o rotas', () => {
    expect(parseProposal('no es json', [])).toBeNull()
    expect(parseProposal('{"action":"crear","title":"","after":""}', [])).toBeNull()
  })
})

describe('proponer y aplicar de punta a punta', () => {
  it('corrige una ficha existente solo al confirmar', async () => {
    const business = await createBusiness(config, 'otro')
    const entry = await addKnowledgeEntry({ businessId: business.id, title: 'Precios', content: 'Corte de dama $10.000.', sourceType: 'manual', sourceUrl: null })
    fakeLlm(`{"action":"editar","entryId":"${entry.id}","title":"Precios","after":"Corte de dama $12.000.","summary":"Actualicé el precio"}`)

    const full = (await getBusiness(business.id))!
    const proposal = await proposeEdit(business.id, full.config, 'el corte de dama ahora son 12 lucas')
    expect(proposal).toMatchObject({ action: 'editar', entryId: entry.id })

    // Hasta acá no cambió nada.
    expect((await listKnowledge(business.id))[0].content).toBe('Corte de dama $10.000.')

    await applyEdit(business.id, proposal!)
    const after = await listKnowledge(business.id)
    expect(after).toHaveLength(1)
    expect(after[0].content).toBe('Corte de dama $12.000.')
  })

  it('agrega una ficha nueva cuando es información que no existía', async () => {
    const business = await createBusiness(config, 'otro')
    fakeLlm('{"action":"crear","entryId":null,"title":"Delivery","after":"Los domingos no hacemos delivery.","summary":"Nueva regla"}')
    const full = (await getBusiness(business.id))!
    const proposal = await proposeEdit(business.id, full.config, 'avisa que los domingos no hay delivery')
    await applyEdit(business.id, proposal!)
    const entries = await listKnowledge(business.id)
    expect(entries.map((e) => e.title)).toContain('Delivery')
  })
})
