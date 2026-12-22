import { lookup as lookupCallback } from 'dns'
import { lookup } from 'dns/promises'
import { BlockList, isIP, type LookupFunction } from 'net'
import { Agent } from 'undici'

/**
 * El importador de conocimiento descarga una URL que elige el usuario, desde el
 * servidor. Sin control, eso permite SSRF: apuntar a la metadata del cloud
 * (169.254.169.254 en AWS/GCP, que devuelve credenciales) o a servicios
 * internos que no están expuestos a internet.
 */

/**
 * Rangos que nunca se descargan. `BlockList` compara los bytes de la dirección, así que da igual cómo venga
 * escrita (`::ffff:169.254.169.254` y `::ffff:a9fe:a9fe` son la misma): la regex anterior solo reconocía la
 * forma con puntos, y `new URL()` normaliza el host a la hexadecimal.
 */
const blocked = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, incluye la metadata del cloud
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reservado
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4')
}
for (const [net, prefix] of [
  ['::', 128], // sin especificar
  ['::1', 128],
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
  ['64:ff9b::', 96], // NAT64: encapsula una IPv4 cualquiera
  ['100::', 64],
  ['2001:db8::', 32],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6')
}

/** Saca la IPv4 incrustada en una IPv6 mapeada (`::ffff:a.b.c.d`) o compatible (`::a.b.c.d`), en cualquier notación. */
function embeddedIpv4(ip: string): string | null {
  const groups = expandIpv6(ip)
  if (!groups) return null
  const high = groups.slice(0, 5).every((g) => g === 0)
  const mapped = groups[5] === 0xffff || groups[5] === 0
  if (!high || !mapped) return null
  return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`
}

function expandIpv6(ip: string): number[] | null {
  let value = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]
  const dotted = value.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (dotted) {
    const [a, b, c, d] = [dotted[2], dotted[3], dotted[4], dotted[5]].map(Number)
    value = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const halves = value.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 0) return null
  const all = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  const nums = all.map((g) => parseInt(g, 16))
  return nums.length === 8 && nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffff) ? nums : null
}

export function isPrivateAddress(ip: string): boolean {
  const value = ip.replace(/^\[|\]$/g, '')
  const family = isIP(value)
  if (family === 4) return blocked.check(value, 'ipv4')
  if (family === 6) {
    if (blocked.check(value, 'ipv6')) return true
    const inner = embeddedIpv4(value)
    return inner ? blocked.check(inner, 'ipv4') : false
  }
  // Algo que no es una IP válida no se descarga.
  return true
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string }

/**
 * Valida una URL antes de descargarla. Resuelve el DNS y revisa la IP real,
 * porque un dominio público puede apuntar a una dirección interna.
 */
export async function assertPublicUrl(raw: string): Promise<UrlCheck> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, reason: 'La URL no es válida.' }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'Solo se pueden importar direcciones http o https.' }
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '')

  if (/^localhost$/i.test(hostname) || hostname.endsWith('.localhost')) {
    return { ok: false, reason: 'No se pueden importar direcciones internas.' }
  }

  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) {
      return { ok: false, reason: 'No se pueden importar direcciones internas.' }
    }
    return { ok: true, url }
  }

  try {
    const resolved = await lookup(hostname, { all: true })
    if (resolved.length === 0) {
      return { ok: false, reason: 'No se pudo resolver el dominio.' }
    }
    if (resolved.some((entry) => isPrivateAddress(entry.address))) {
      return { ok: false, reason: 'No se pueden importar direcciones internas.' }
    }
  } catch {
    return { ok: false, reason: 'No se pudo resolver el dominio.' }
  }

  return { ok: true, url }
}

/**
 * Resuelve el dominio y solo entrega direcciones públicas. Se usa al ABRIR la conexión: revisar antes y
 * dejar que la descarga vuelva a resolver permitía que el dominio cambiara a una IP interna entre medio
 * (DNS rebinding). Así, la dirección revisada es la misma a la que se conecta.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookupCallback(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0)
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(new Error('No se pueden importar direcciones internas.') as NodeJS.ErrnoException, '', 0)
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

/** Conexiones para descargar direcciones que elige el usuario (usar con el `fetch` de undici). */
export const publicOnlyAgent = new Agent({ connect: { lookup: publicLookup } })
