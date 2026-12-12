const GRAPH_VERSION = 'v20.0'

export interface DiscoveredWhatsAppNumber {
  id: string
  displayPhoneNumber: string
  verifiedName: string
}

export interface DiscoveredInstagramAccount {
  id: string
  username: string
  pageName: string
}

export async function graph<T>(path: string, token: string): Promise<T> {
  const separator = path.includes('?') ? '&' : '?'
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${path}${separator}access_token=${encodeURIComponent(token)}`

  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new Error('No se pudo contactar a Meta. Revisa la conexión del servidor.')
  }

  const raw = await res.text()
  let data: (T & { error?: { message?: string } }) | null = null
  try {
    data = JSON.parse(raw)
  } catch {
    // Un proxy o una página de error pueden devolver algo que no es JSON.
    throw new Error(`Meta devolvió una respuesta inesperada (HTTP ${res.status}).`)
  }

  if (!res.ok || data?.error) {
    throw new Error(data?.error?.message || `Meta respondió ${res.status}`)
  }
  return data as T
}

export async function graphPost<T>(path: string, token: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new Error('No se pudo contactar a Meta. Revisa la conexión del servidor.')
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null
  if (!res.ok || !data || data.error) {
    throw new Error(data?.error?.message || `Meta respondió ${res.status}`)
  }
  return data as T
}

interface MeBusinessesResponse {
  data?: Array<{
    owned_whatsapp_business_accounts?: {
      data?: Array<{
        phone_numbers?: {
          data?: Array<{ id: string; display_phone_number?: string; verified_name?: string }>
        }
      }>
    }
  }>
}

interface DebugTokenResponse {
  data?: {
    granular_scopes?: Array<{ scope: string; target_ids?: string[] }>
  }
}

/**
 * Las cuentas de WhatsApp (WABA) a las que da acceso el token, leídas desde
 * el propio token en vez de desde `me/businesses`. `me/businesses` exige el
 * permiso `business_management`, que Meta no siempre deja marcar al generar
 * un token de usuario del sistema (solo deja elegir los permisos de
 * WhatsApp). Esto evita depender de ese permiso: el token conoce sus propios
 * alcances, y de ahí se sacan los ID de las cuentas que sí puede leer con
 * `whatsapp_business_management`.
 */
async function wabaIdsFromToken(token: string): Promise<string[]> {
  const data = await graph<DebugTokenResponse>(`debug_token?input_token=${encodeURIComponent(token)}`, token)
  const scopes = data.data?.granular_scopes ?? []
  const ids = new Set<string>()
  for (const scope of scopes) {
    if (scope.scope === 'whatsapp_business_management' || scope.scope === 'whatsapp_business_messaging') {
      for (const id of scope.target_ids ?? []) ids.add(id)
    }
  }
  return [...ids]
}

/**
 * Lista los números de WhatsApp a los que da acceso el token, para que el
 * usuario elija de una lista en vez de tener que buscar el phone number ID a
 * mano en el panel de Meta.
 */
export async function discoverWhatsAppNumbers(
  token: string,
): Promise<DiscoveredWhatsAppNumber[]> {
  const numbers: DiscoveredWhatsAppNumber[] = []

  // Camino normal: funciona cuando el token tiene business_management.
  try {
    const fields =
      'owned_whatsapp_business_accounts{phone_numbers{id,display_phone_number,verified_name}}'
    const data = await graph<MeBusinessesResponse>(
      `me/businesses?fields=${encodeURIComponent(fields)}`,
      token,
    )
    for (const business of data.data ?? []) {
      for (const waba of business.owned_whatsapp_business_accounts?.data ?? []) {
        for (const phone of waba.phone_numbers?.data ?? []) {
          numbers.push({
            id: phone.id,
            displayPhoneNumber: phone.display_phone_number ?? phone.id,
            verifiedName: phone.verified_name ?? '',
          })
        }
      }
    }
  } catch {
    // Sin business_management: se sigue con el camino de abajo.
  }
  if (numbers.length > 0) return numbers

  // Camino alterno: directo a las cuentas que el propio token sabe que puede leer.
  const wabaIds = await wabaIdsFromToken(token)
  for (const wabaId of wabaIds) {
    try {
      const waba = await graph<{
        phone_numbers?: { data?: Array<{ id: string; display_phone_number?: string; verified_name?: string }> }
      }>(`${wabaId}?fields=phone_numbers{id,display_phone_number,verified_name}`, token)
      for (const phone of waba.phone_numbers?.data ?? []) {
        numbers.push({
          id: phone.id,
          displayPhoneNumber: phone.display_phone_number ?? phone.id,
          verifiedName: phone.verified_name ?? '',
        })
      }
    } catch {
      // Esta cuenta en particular no se pudo leer; se sigue con las demás.
    }
  }
  return numbers
}

interface MeAccountsResponse {
  data?: Array<{
    name?: string
    instagram_business_account?: { id: string; username?: string }
  }>
}

/**
 * Lista las cuentas de Instagram Business/Creator vinculadas a las páginas a
 * las que da acceso el token.
 */
export async function discoverInstagramAccounts(
  token: string,
): Promise<DiscoveredInstagramAccount[]> {
  const fields = 'name,instagram_business_account{id,username}'
  const data = await graph<MeAccountsResponse>(
    `me/accounts?fields=${encodeURIComponent(fields)}`,
    token,
  )

  const accounts: DiscoveredInstagramAccount[] = []
  for (const page of data.data ?? []) {
    const ig = page.instagram_business_account
    if (!ig) continue
    accounts.push({
      id: ig.id,
      username: ig.username ?? ig.id,
      pageName: page.name ?? '',
    })
  }
  return accounts
}

/** Confirma que el par (número, token) funciona antes de guardarlo. */
export async function verifyWhatsAppNumber(
  phoneNumberId: string,
  token: string,
): Promise<{ displayPhoneNumber: string; verifiedName: string }> {
  const data = await graph<{ display_phone_number?: string; verified_name?: string }>(
    `${phoneNumberId}?fields=display_phone_number,verified_name`,
    token,
  )
  return {
    displayPhoneNumber: data.display_phone_number ?? phoneNumberId,
    verifiedName: data.verified_name ?? '',
  }
}

/** Confirma que el par (cuenta de Instagram, token) funciona antes de guardarlo. */
export async function verifyInstagramAccount(
  accountId: string,
  token: string,
): Promise<{ username: string }> {
  const data = await graph<{ username?: string }>(`${accountId}?fields=username`, token)
  return { username: data.username ?? accountId }
}

interface WabaListResponse {
  data?: Array<{
    owned_whatsapp_business_accounts?: { data?: Array<{ id: string; phone_numbers?: { data?: Array<{ id: string }> } }> }
    client_whatsapp_business_accounts?: { data?: Array<{ id: string; phone_numbers?: { data?: Array<{ id: string }> } }> }
  }>
}

/**
 * Suscribe la app de Meta de la plataforma a la cuenta de WhatsApp Business
 * (WABA) dueña del número. Sin esto Meta no le manda al webhook los mensajes
 * de ese número: el negocio queda "conectado" en el panel pero el agente
 * nunca recibe nada. Es lo que hace falta para que cada empresa conecte su
 * propio número a la misma plataforma.
 *
 * Busca la WABA tanto entre las propias como entre las compartidas con la
 * plataforma (el caso de una empresa cliente que le dio acceso). No es
 * bloqueante: si el token no alcanza para esto, se informa qué falta.
 */
/**
 * La cuenta de WhatsApp Business (WABA) dueña de un número. La necesitan
 * tanto la suscripción al webhook como las plantillas: Meta las guarda a
 * nivel de WABA, no de número. Devuelve null si el token no alcanza.
 */
export async function resolveWabaId(phoneNumberId: string, token: string): Promise<string | null> {
  let wabaId: string | undefined
  try {
    const fields =
      'owned_whatsapp_business_accounts{id,phone_numbers{id}},client_whatsapp_business_accounts{id,phone_numbers{id}}'
    const data = await graph<WabaListResponse>(`me/businesses?fields=${encodeURIComponent(fields)}`, token)
    for (const business of data.data ?? []) {
      const wabas = [
        ...(business.owned_whatsapp_business_accounts?.data ?? []),
        ...(business.client_whatsapp_business_accounts?.data ?? []),
      ]
      const owner = wabas.find((waba) => waba.phone_numbers?.data?.some((phone) => phone.id === phoneNumberId))
      if (owner) {
        wabaId = owner.id
        break
      }
    }
  } catch {
    // Sin business_management: se sigue con el camino de abajo, directo desde el token.
  }

  // Camino alterno: igual que discoverWhatsAppNumbers, para tokens sin business_management.
  if (!wabaId) {
    try {
      const wabaIds = await wabaIdsFromToken(token)
      for (const id of wabaIds) {
        const waba = await graph<{ phone_numbers?: { data?: Array<{ id: string }> } }>(
          `${id}?fields=phone_numbers{id}`,
          token,
        ).catch(() => null)
        if (waba?.phone_numbers?.data?.some((phone) => phone.id === phoneNumberId)) {
          wabaId = id
          break
        }
      }
    } catch (error) {
      console.error('[meta] no se pudo leer la cuenta de WhatsApp Business del número:', error)
      return null
    }
  }

  return wabaId ?? null
}

export async function subscribeWhatsAppWebhooks(
  phoneNumberId: string,
  token: string,
): Promise<{ subscribed: true } | { subscribed: false; reason: string }> {
  const wabaId = await resolveWabaId(phoneNumberId, token)
  if (!wabaId) {
    return {
      subscribed: false,
      reason: 'El token no da acceso a la cuenta de WhatsApp Business del número, así que no se pudo activar la recepción de mensajes. Suscribe la app al WABA desde Meta (subscribed_apps) o usa un token con permiso whatsapp_business_management.',
    }
  }

  try {
    await graphPost(`${wabaId}/subscribed_apps`, token)
    return { subscribed: true }
  } catch (error) {
    return {
      subscribed: false,
      reason: `Meta no permitió activar la recepción de mensajes del número: ${error instanceof Error ? error.message : 'error desconocido'}.`,
    }
  }
}
