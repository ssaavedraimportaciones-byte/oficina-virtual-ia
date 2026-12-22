import { createAnthropicProvider } from './anthropic'
import { env } from './env'
import { createOpenAiProvider } from './openai'
import type { LlmCompletion, LlmProvider, LlmRequest } from './types'

export * from './types'

let cached: LlmProvider | null = null
const cachedFallback = new Map<LlmProvider['id'], LlmProvider | null>()
let cachedSmall: LlmProvider | undefined

/** Qué proveedor está configurado, sin construirlo. Sirve para el panel. */
export function providerStatus(): {
  configured: boolean
  id: 'anthropic' | 'openai' | null
  model: string | null
} {
  const preferred = env('LLM_PROVIDER')
  const hasAnthropic = Boolean(env('ANTHROPIC_API_KEY'))
  // Con OPENAI_BASE_URL (modelo local o servicio compatible) no hace falta clave.
  const hasOpenAi = Boolean(env('OPENAI_API_KEY')) || Boolean(env('OPENAI_BASE_URL'))

  if (preferred === 'openai' && hasOpenAi) {
    return { configured: true, id: 'openai', model: env('OPENAI_MODEL') || 'gpt-4o' }
  }
  if (preferred === 'anthropic' && hasAnthropic) {
    return {
      configured: true,
      id: 'anthropic',
      model: env('ANTHROPIC_MODEL') || 'claude-sonnet-5',
    }
  }
  if (hasAnthropic) {
    return {
      configured: true,
      id: 'anthropic',
      model: env('ANTHROPIC_MODEL') || 'claude-sonnet-5',
    }
  }
  if (hasOpenAi) {
    return { configured: true, id: 'openai', model: env('OPENAI_MODEL') || 'gpt-4o' }
  }
  return { configured: false, id: null, model: null }
}

/**
 * Elige el proveedor según LLM_PROVIDER, o el que tenga clave cargada. Si están
 * las dos claves y no se aclara cuál usar, gana Anthropic.
 */
export function getProvider(): LlmProvider {
  if (cached) return cached

  const status = providerStatus()
  if (!status.configured) {
    throw new Error(
      'No hay ningún proveedor de IA configurado. Carga ANTHROPIC_API_KEY o OPENAI_API_KEY para que el agente pueda responder.',
    )
  }

  cached =
    status.id === 'openai'
      ? createOpenAiProvider(env('OPENAI_API_KEY') ?? '')
      : createAnthropicProvider(env('ANTHROPIC_API_KEY') as string)

  return cached
}

/**
 * El otro proveedor, si también está configurado: se usa solo cuando el principal falla
 * (caída, sin saldo, límite de uso). null si hay uno solo.
 */
export function getFallbackProvider(primaryId?: LlmProvider['id']): LlmProvider | null {
  let id = primaryId
  if (!id) {
    try {
      id = getProvider().id
    } catch {
      return null
    }
  }
  if (cachedFallback.has(id)) return cachedFallback.get(id) ?? null
  const hasAnthropic = Boolean(env('ANTHROPIC_API_KEY'))
  const hasOpenAi = Boolean(env('OPENAI_API_KEY')) || Boolean(env('OPENAI_BASE_URL'))
  const made =
    id === 'anthropic'
      ? hasOpenAi
        ? createOpenAiProvider(env('OPENAI_API_KEY') ?? '')
        : null
      : hasAnthropic
        ? createAnthropicProvider(env('ANTHROPIC_API_KEY') as string)
        : null
  cachedFallback.set(id, made)
  return made
}

/**
 * Modelo chico y barato para tareas simples (la ficha del contacto). Con Anthropic es Haiku
 * (ANTHROPIC_SMALL_MODEL lo cambia); con otro proveedor, el mismo de siempre.
 */
export function getSmallProvider(): LlmProvider {
  if (cachedSmall) return cachedSmall
  const primary = getProvider()
  cachedSmall =
    primary.id === 'anthropic'
      ? createAnthropicProvider(env('ANTHROPIC_API_KEY') as string, env('ANTHROPIC_SMALL_MODEL') || 'claude-haiku-5-5')
      : primary
  return cachedSmall
}

/**
 * ¿Vale la pena probar con el otro proveedor? Sí ante fallas del proveedor o de la cuenta
 * (red, tiempo agotado, 429, 5xx, clave inválida, sin saldo, modelo retirado). No ante un 400
 * por un pedido mal armado: ese error es nuestro y el otro proveedor tampoco lo aceptaría.
 */
export function shouldFallback(error: unknown): boolean {
  const status = (error as { status?: number })?.status
  const message = error instanceof Error ? error.message : String(error)
  if (/credit balance|insufficient[_ ]quota|quota|billing/i.test(message)) return true
  if (status === undefined) return true
  return status === 401 || status === 402 || status === 403 || status === 404 || status === 408 || status === 429 || status >= 500
}

/**
 * Pide la respuesta al proveedor principal y, si falla por algo del proveedor, al otro. Así una
 * caída de Anthropic u OpenAI no deja al cliente sin respuesta cuando hay clave de los dos.
 */
export async function completeWithFallback(request: LlmRequest, primary: LlmProvider = getProvider()): Promise<LlmCompletion> {
  try {
    return await primary.complete(request)
  } catch (error) {
    const fallback = shouldFallback(error) ? getFallbackProvider(primary.id) : null
    if (!fallback || fallback.id === primary.id) throw error
    console.error(`[llm] falló ${primary.id}, se responde con ${fallback.id}:`, (error as { status?: number })?.status ?? error)
    return fallback.complete(request)
  }
}

/** Solo para tests: fuerza releer las variables de entorno. */
export function resetProvider(): void {
  cached = null
  cachedFallback.clear()
  cachedSmall = undefined
}
