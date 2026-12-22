/**
 * Qué tan capaz es el equipo para dibujar la escena 3D. Antes se decidía solo por el tamaño de
 * pantalla y el puntero: toda tablet (también un iPad potente) caía en "celular", y una tablet
 * Android barata con pantalla grande recibía más píxeles que un celular sin tener mejor GPU.
 * Ahora se mira la tarjeta gráfica, la memoria y los núcleos.
 */
export type Tier = 'low' | 'mid' | 'high'

export interface DeviceInfo {
  tier: Tier
  gpu: string
  /** Pantalla de celular (ancho hasta 820 px). */
  phone: boolean
  /** Puntero táctil: celular o tableta. */
  coarse: boolean
  /** Versión liviana: menos detalle, sin sombras ni suavizado por hardware. */
  lite: boolean
}

let cached: DeviceInfo | null = null

function readGpu(): string {
  try {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl') || c.getContext('experimental-webgl')) as WebGLRenderingContext | null
    if (!gl) return ''
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return name.toLowerCase()
  } catch {
    return ''
  }
}

/** 0 = débil, 1 = medio, 2 = fuerte. Sin pistas, medio. */
export function gpuScore(gpu: string): 0 | 1 | 2 {
  if (!gpu) return 1
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(gpu)) return 0
  if (/apple/.test(gpu)) return 2
  if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|amd radeon\(tm\) (?:rx|pro)|intel\(r\) arc|apple m\d/.test(gpu)) return 2
  if (/intel|radeon|amd/.test(gpu)) return 1
  const adreno = gpu.match(/adreno[^0-9]*(\d{3})/)
  if (adreno) {
    const n = Number(adreno[1])
    return n >= 740 ? 2 : n >= 640 ? 1 : 0
  }
  const mali = gpu.match(/mali-?g(\d{2,3})/)
  if (mali) {
    const n = Number(mali[1])
    if (n >= 710) return 2
    if (n === 610 || (n >= 76 && n < 100)) return 1
    return 0
  }
  if (/mali|powervr|videocore|vivante|tegra/.test(gpu)) return 0
  return 1
}

export function getDevice(): DeviceInfo {
  if (cached) return cached
  const phone = window.matchMedia('(max-width: 820px)').matches
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const gpu = readGpu()
  let score = gpuScore(gpu)
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  const cores = navigator.hardwareConcurrency || 4
  const apple = /apple/.test(gpu)
  if (mem !== undefined && mem <= 3) score = 0
  else if (mem !== undefined && mem <= 4) score = Math.min(score, 1) as 0 | 1 | 2
  if (!apple && cores <= 4 && score === 2 && coarse) score = 1
  // ?tier=low|mid|high fuerza el nivel (para comparar o probar en una tablet real).
  const forced = new URLSearchParams(window.location.search).get('tier')
  const tier: Tier = forced === 'low' || forced === 'mid' || forced === 'high' ? forced : score === 0 ? 'low' : score === 1 ? 'mid' : 'high'
  const lite = phone || tier === 'low' || (coarse && tier !== 'high')
  cached = { tier, gpu, phone, coarse, lite }
  return cached
}
