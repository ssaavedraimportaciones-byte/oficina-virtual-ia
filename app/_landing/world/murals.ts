import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Light } from './palette'
import { canvasTexture, mulberry32 } from './textures'

/**
 * Murales en los costados ciegos de los edificios (los muros sin ventanas que
 * asoman sobre un vecino más bajo o que dan a un pasaje), como en Santiago y
 * Valparaíso. Nunca van sobre una fachada con ventanas.
 *
 * Seis imágenes emblemáticas de Chile, pintadas a mano en lienzo: el cóndor
 * sobre la cordillera, copihues, los cerros de Valparaíso, un picaflor con
 * chilcos, moáis bajo la Vía Láctea y un volcán del sur con araucarias.
 */

export interface MuralWall {
  /** Centro del mural (en el plano del muro). */
  x: number
  y: number
  z: number
  w: number
  h: number
  /** Giro en Y: 0 mira a +z, π/2 a +x, -π/2 a -x. */
  rotY: number
}

/** Lado lógico del lienzo (se dibuja al doble en computador, ver configureTextures). */
const S = 640
type G = CanvasRenderingContext2D

const vgrad = (g: G, y0: number, y1: number, stops: [number, string][]) => {
  const gr = g.createLinearGradient(0, y0, 0, y1)
  for (const [o, c] of stops) gr.addColorStop(o, c)
  return gr
}

/** Halo suave (sol, luna, bokeh). */
function glow(g: G, x: number, y: number, r: number, color: string, alpha: number) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r)
  gr.addColorStop(0, `rgba(${color},${alpha})`)
  gr.addColorStop(1, `rgba(${color},0)`)
  g.fillStyle = gr
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

/** Pintura sobre estuco: poro, juntas tenues y el pie del muro algo más sucio. */
function weather(g: G, seed: number) {
  const rand = mulberry32(seed)
  for (let i = 0; i < 2600; i += 1) {
    const s = 0.5 + rand() * 1.8
    g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${rand() * 0.07})` : `rgba(0,0,0,${rand() * 0.09})`
    g.fillRect(rand() * S, rand() * S, s, s)
  }
  g.strokeStyle = 'rgba(0,0,0,0.05)'
  g.lineWidth = 1
  for (let y = 52; y < S; y += 80) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(S, y + 1)
    g.stroke()
  }
  g.fillStyle = vgrad(g, S * 0.86, S, [
    [0, 'rgba(20,16,12,0)'],
    [1, 'rgba(20,16,12,0.22)'],
  ])
  g.fillRect(0, S * 0.86, S, S * 0.14)
}

// --- 1. Cóndor sobre la cordillera, al atardecer ---------------------------------------
function condor(g: G) {
  g.fillStyle = vgrad(g, 0, S * 0.72, [
    [0, '#1d1650'],
    [0.35, '#5e2a78'],
    [0.62, '#d9506e'],
    [0.82, '#f59149'],
    [1, '#ffd27a'],
  ])
  g.fillRect(0, 0, S, S)
  // Sol con franjas, a la manera de los murales del cerro
  glow(g, 320, 380, 280, '255,190,110', 0.55)
  g.save()
  g.beginPath()
  g.arc(320, 380, 120, 0, Math.PI * 2)
  g.clip()
  g.fillStyle = vgrad(g, 260, 500, [
    [0, '#ffe7a3'],
    [1, '#ff9a52'],
  ])
  g.fillRect(180, 250, 280, 280)
  g.fillStyle = 'rgba(217,80,110,0.85)'
  for (let k = 0; k < 6; k += 1) g.fillRect(180, 392 + k * 18, 280, 3 + k * 2)
  g.restore()
  // Rayos
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let k = 0; k < 14; k += 1) {
    const a = Math.PI + (k / 13) * Math.PI
    g.fillStyle = 'rgba(255,200,140,0.05)'
    g.beginPath()
    g.moveTo(320, 380)
    g.lineTo(320 + Math.cos(a - 0.05) * 700, 380 + Math.sin(a - 0.05) * 700)
    g.lineTo(320 + Math.cos(a + 0.05) * 700, 380 + Math.sin(a + 0.05) * 700)
    g.closePath()
    g.fill()
  }
  g.restore()
  // Cordillera en tres planos, con caras en sombra y nieve
  const range = (base: number, peaks: [number, number][], fill: string, shade: string, snow: number) => {
    const path = new Path2D()
    path.moveTo(-10, S)
    path.lineTo(-10, base)
    for (const [x, y] of peaks) path.lineTo(x, y)
    path.lineTo(S + 10, base)
    path.lineTo(S + 10, S)
    path.closePath()
    g.fillStyle = fill
    g.fill(path)
    g.save()
    g.clip(path)
    peaks.forEach(([x, y], i) => {
      if (i === 0 || i === peaks.length - 1) return
      const [nx, ny] = peaks[i + 1]
      // Cara en sombra: del pico hacia el valle siguiente
      g.fillStyle = shade
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(nx, ny)
      g.lineTo(x + (nx - x) * 0.35, S)
      g.closePath()
      g.fill()
      if (!snow) return
      const d = snow * (ny - y > 0 ? 1 : 0.6)
      g.fillStyle = 'rgba(255,244,240,0.92)'
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - d * 0.7, y + d)
      g.lineTo(x - d * 0.35, y + d * 0.78)
      g.lineTo(x - d * 0.1, y + d * 1.12)
      g.lineTo(x + d * 0.25, y + d * 0.8)
      g.lineTo(x + d * 0.55, y + d * 1.05)
      g.lineTo(x + d * 0.8, y + d * 0.7)
      g.closePath()
      g.fill()
      g.fillStyle = 'rgba(190,170,210,0.55)'
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + d * 0.8, y + d * 0.7)
      g.lineTo(x + d * 0.25, y + d * 0.8)
      g.closePath()
      g.fill()
    })
    g.restore()
  }
  range(
    540,
    [
      [-10, 540],
      [70, 430],
      [140, 480],
      [230, 370],
      [330, 465],
      [420, 390],
      [520, 470],
      [600, 410],
      [650, 490],
    ],
    '#7b5fa4',
    'rgba(60,40,100,0.45)',
    46,
  )
  range(
    590,
    [
      [-10, 590],
      [90, 520],
      [190, 570],
      [300, 500],
      [410, 570],
      [520, 515],
      [650, 580],
    ],
    '#4d3a7c',
    'rgba(30,20,60,0.4)',
    26,
  )
  range(
    640,
    [
      [-10, 650],
      [160, 610],
      [330, 645],
      [480, 605],
      [650, 640],
    ],
    '#2a1f4a',
    'rgba(10,8,30,0.35)',
    0,
  )
  // El cóndor, alas abiertas, con contraluz anaranjado
  g.save()
  g.translate(320, 215)
  const ink = '#121018'
  for (const side of [-1, 1]) {
    g.save()
    g.scale(side, 1)
    // Plumas primarias: los «dedos» de la punta del ala
    for (let f = 0; f < 7; f += 1) {
      const ax = 196 + f * 11
      const ay = -30 + f * 13
      const ang = -0.38 + f * 0.13
      g.save()
      g.translate(ax, ay)
      g.rotate(ang)
      g.fillStyle = ink
      g.beginPath()
      g.moveTo(-10, -9)
      g.quadraticCurveTo(52, -12, 92 - f * 4, -1)
      g.quadraticCurveTo(52, 9, -10, 9)
      g.closePath()
      g.fill()
      g.restore()
    }
    // Ala
    g.fillStyle = ink
    g.beginPath()
    g.moveTo(0, 4)
    g.bezierCurveTo(60, -54, 150, -62, 214, -40)
    g.lineTo(270, 52)
    g.bezierCurveTo(200, 70, 120, 62, 40, 50)
    g.closePath()
    g.fill()
    // Banda plateada del dorso del ala: se afina hacia la punta y sigue la curva del ala
    const band = g.createLinearGradient(0, 6, 0, 44)
    band.addColorStop(0, 'rgba(236,230,220,0.95)')
    band.addColorStop(1, 'rgba(170,164,160,0.75)')
    g.fillStyle = band
    g.beginPath()
    g.moveTo(46, 30)
    g.bezierCurveTo(100, 6, 170, 0, 236, 14)
    g.bezierCurveTo(200, 24, 150, 34, 104, 40)
    g.bezierCurveTo(80, 42, 60, 40, 46, 30)
    g.closePath()
    g.fill()
    // Bordes de pluma, cortos y sesgados (sin rayas de lado a lado)
    g.strokeStyle = 'rgba(18,16,24,0.35)'
    g.lineWidth = 1.5
    for (let k = 0; k < 9; k += 1) {
      const x = 74 + k * 18
      const y = 22 - k * 1.2
      g.beginPath()
      g.moveTo(x, y + 4)
      g.quadraticCurveTo(x + 6, y + 10, x + 4, y + 18 - k * 0.8)
      g.stroke()
    }
    // Plumas secundarias del borde de salida: puntas agudas, no un festón
    g.fillStyle = ink
    for (let k = 0; k < 11; k += 1) {
      const x = 52 + k * 19
      g.beginPath()
      g.moveTo(x - 9, 44)
      g.quadraticCurveTo(x - 2, 66 + (k % 2) * 6, x + 4, 74 + (k % 2) * 6)
      g.quadraticCurveTo(x + 9, 60, x + 11, 44)
      g.closePath()
      g.fill()
    }
    // Contraluz del atardecer en el borde del ala
    g.strokeStyle = 'rgba(255,150,80,0.85)'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(4, 2)
    g.bezierCurveTo(60, -54, 150, -62, 214, -40)
    g.stroke()
    g.restore()
  }
  // Cuerpo, collar blanco y cabeza con pico ganchudo
  g.fillStyle = ink
  g.beginPath()
  g.ellipse(0, 40, 34, 62, 0, 0, Math.PI * 2)
  g.fill()
  g.beginPath()
  g.moveTo(-26, 96)
  g.lineTo(0, 140)
  g.lineTo(26, 96)
  g.closePath()
  g.fill()
  g.fillStyle = '#f3efe6'
  g.beginPath()
  g.ellipse(0, -6, 30, 14, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#b07468'
  g.beginPath()
  g.ellipse(0, -28, 15, 17, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#7d4a44'
  g.beginPath()
  g.ellipse(0, -42, 8, 6, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#e8dcc8'
  g.beginPath()
  g.moveTo(-5, -18)
  g.quadraticCurveTo(0, -4, 6, -12)
  g.quadraticCurveTo(4, -20, -5, -18)
  g.fill()
  g.restore()
}

// --- 2. Copihues ------------------------------------------------------------------------
function copihues(g: G) {
  const bg = g.createRadialGradient(320, 300, 40, 320, 320, 460)
  bg.addColorStop(0, '#24807a')
  bg.addColorStop(1, '#0a2e35')
  g.fillStyle = bg
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(17)
  // Enredadera
  const vines: [number, number][][] = []
  for (let k = 0; k < 7; k += 1) {
    const x0 = -40 + k * 110 + rand() * 30
    const pts: [number, number][] = []
    for (let y = -20; y <= S + 40; y += 60) pts.push([x0 + Math.sin(y * 0.012 + k) * 46, y])
    vines.push(pts)
    g.strokeStyle = '#1f4a26'
    g.lineWidth = 7
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length - 1; i += 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2
      const my = (pts[i][1] + pts[i + 1][1]) / 2
      g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my)
    }
    g.stroke()
    g.strokeStyle = 'rgba(140,190,110,0.35)'
    g.lineWidth = 2
    g.stroke()
  }
  // Hojas brillantes
  const leaf = (x: number, y: number, a: number, s: number) => {
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.scale(s, s)
    const lg = g.createLinearGradient(0, -14, 0, 14)
    lg.addColorStop(0, '#5f9a3c')
    lg.addColorStop(1, '#1e5228')
    g.fillStyle = lg
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(26, -18, 64, 0)
    g.quadraticCurveTo(26, 18, 0, 0)
    g.fill()
    g.strokeStyle = 'rgba(200,235,160,0.55)'
    g.lineWidth = 1.6
    g.beginPath()
    g.moveTo(2, 0)
    g.lineTo(60, 0)
    g.stroke()
    g.fillStyle = 'rgba(255,255,255,0.18)'
    g.beginPath()
    g.ellipse(24, -5, 14, 3, -0.15, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  for (const pts of vines) {
    for (let i = 1; i < pts.length; i += 1) {
      const [x, y] = pts[i]
      leaf(x, y, -0.6 - rand() * 0.6, 0.8 + rand() * 0.5)
      leaf(x, y + 20, Math.PI + 0.6 + rand() * 0.6, 0.8 + rand() * 0.5)
    }
  }
  // Flores: campanas de seis tépalos, carnosas, con pintitas claras
  const bell = (x: number, y: number, s: number, rot: number, white: boolean) => {
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.scale(s, s)
    const dark = white ? '#cdbfb0' : '#7c0a1c'
    const mid = white ? '#fbf6ee' : '#d4233b'
    const hi = white ? '#ffffff' : '#ff6b78'
    const body = g.createLinearGradient(-34, 0, 34, 0)
    body.addColorStop(0, dark)
    body.addColorStop(0.42, mid)
    body.addColorStop(0.55, hi)
    body.addColorStop(1, dark)
    g.fillStyle = body
    g.beginPath()
    g.moveTo(-9, 6)
    g.bezierCurveTo(-26, 40, -38, 86, -34, 118)
    g.quadraticCurveTo(-22, 110, -17, 122)
    g.quadraticCurveTo(-8, 112, 0, 126)
    g.quadraticCurveTo(8, 112, 17, 122)
    g.quadraticCurveTo(22, 110, 34, 118)
    g.bezierCurveTo(38, 86, 26, 40, 9, 6)
    g.closePath()
    g.fill()
    // Nervaduras de los tépalos
    g.strokeStyle = white ? 'rgba(150,130,110,0.45)' : 'rgba(90,0,20,0.5)'
    g.lineWidth = 1.6
    for (const dx of [-1, -0.45, 0.1, 0.6]) {
      g.beginPath()
      g.moveTo(dx * 6, 12)
      g.quadraticCurveTo(dx * 22, 60, dx * 30, 116)
      g.stroke()
    }
    // Pintitas claras del interior
    g.fillStyle = white ? 'rgba(220,170,170,0.6)' : 'rgba(255,210,215,0.55)'
    for (let k = 0; k < 14; k += 1) {
      g.beginPath()
      g.arc(-20 + rand() * 40, 70 + rand() * 40, 1.4 + rand() * 1.4, 0, Math.PI * 2)
      g.fill()
    }
    // Cáliz y pedúnculo
    g.fillStyle = '#2f6a2c'
    g.beginPath()
    g.moveTo(-12, 10)
    g.lineTo(0, -6)
    g.lineTo(12, 10)
    g.quadraticCurveTo(0, 16, -12, 10)
    g.fill()
    g.strokeStyle = '#2f6a2c'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(0, -4)
    g.quadraticCurveTo(-8, -24, 4, -40)
    g.stroke()
    g.restore()
  }
  const flowers: [number, number, number, number, boolean][] = []
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const x = 70 + col * 165 + (row % 2) * 70 + (rand() - 0.5) * 40
      const y = 40 + row * 150 + (rand() - 0.5) * 40
      flowers.push([x, y, 0.85 + rand() * 0.35, (rand() - 0.5) * 0.5, rand() < 0.22])
    }
  }
  flowers.sort((a, b) => a[1] - b[1]).forEach(([x, y, s, r, w]) => bell(x, y, s, r, w))
  // Brillo general de mural recién pintado
  glow(g, 260, 220, 360, '255,240,220', 0.08)
}

// --- 3. Cerros de Valparaíso ----------------------------------------------------------
function valparaiso(g: G) {
  g.fillStyle = vgrad(g, 0, S * 0.62, [
    [0, '#3f9fd6'],
    [0.6, '#9fd8ec'],
    [1, '#ffe2b8'],
  ])
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(29)
  glow(g, 520, 120, 200, '255,230,170', 0.5)
  g.fillStyle = '#fff3c9'
  g.beginPath()
  g.arc(520, 120, 44, 0, Math.PI * 2)
  g.fill()
  // Nubes
  const cloud = (x: number, y: number, s: number) => {
    g.fillStyle = 'rgba(255,255,255,0.88)'
    for (const [dx, dy, r] of [
      [0, 0, 26],
      [26, -12, 30],
      [56, 0, 24],
      [28, 8, 26],
    ]) {
      g.beginPath()
      g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
      g.fill()
    }
  }
  cloud(60, 90, 1.1)
  cloud(300, 60, 0.8)
  // Mar
  g.fillStyle = vgrad(g, S * 0.8, S, [
    [0, '#2a86b8'],
    [1, '#0f4670'],
  ])
  g.fillRect(0, S * 0.8, S, S * 0.2)
  g.strokeStyle = 'rgba(255,255,255,0.55)'
  g.lineWidth = 2
  for (let y = S * 0.82; y < S; y += 14) {
    g.beginPath()
    for (let x = -10; x < S; x += 30) {
      g.moveTo(x + rand() * 10, y)
      g.quadraticCurveTo(x + 10, y - 4, x + 20, y)
    }
    g.stroke()
  }
  // Un bote
  g.fillStyle = '#d93b2b'
  g.beginPath()
  g.moveTo(470, 590)
  g.lineTo(540, 590)
  g.lineTo(528, 604)
  g.lineTo(480, 604)
  g.closePath()
  g.fill()
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.moveTo(505, 588)
  g.lineTo(505, 548)
  g.lineTo(532, 586)
  g.closePath()
  g.fill()
  // Cerros con casas de colores, del fondo al frente
  const palette = ['#e94f37', '#f6bd38', '#38b6a8', '#5a6fd8', '#f28fb0', '#7cc24a', '#f4efe6', '#f08a24', '#2d9bd6', '#c45bb8']
  const hill = (pts: [number, number][], ground: string, scale: number, rows: number) => {
    const path = new Path2D()
    path.moveTo(pts[0][0], S * 0.82)
    for (const [x, y] of pts) path.lineTo(x, y)
    path.lineTo(pts[pts.length - 1][0], S * 0.82)
    path.closePath()
    g.fillStyle = ground
    g.fill(path)
    const top = (x: number) => {
      for (let i = 0; i < pts.length - 1; i += 1) {
        const [x0, y0] = pts[i]
        const [x1, y1] = pts[i + 1]
        if (x >= x0 && x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
      }
      return S
    }
    for (let r = rows - 1; r >= 0; r -= 1) {
      for (let x = pts[0][0] + 4; x < pts[pts.length - 1][0] - 30 * scale; x += (34 + rand() * 18) * scale) {
        const w = (30 + rand() * 16) * scale
        const h = (26 + rand() * 22) * scale
        const yb = top(x + w / 2) + (r + 1) * 42 * scale + rand() * 6
        if (yb > S * 0.82 + 4) continue
        const c = palette[Math.floor(rand() * palette.length)]
        g.fillStyle = c
        g.fillRect(x, yb - h, w, h)
        // Calamina: líneas verticales
        g.strokeStyle = 'rgba(0,0,0,0.12)'
        g.lineWidth = 1
        for (let lx = x + 3; lx < x + w; lx += 4 * scale) {
          g.beginPath()
          g.moveTo(lx, yb - h)
          g.lineTo(lx, yb)
          g.stroke()
        }
        // Sombra del lado derecho
        g.fillStyle = 'rgba(0,0,0,0.16)'
        g.fillRect(x + w * 0.78, yb - h, w * 0.22, h)
        // Techo
        g.fillStyle = rand() > 0.5 ? '#8c3b2a' : '#5b4a44'
        g.beginPath()
        g.moveTo(x - 3 * scale, yb - h)
        g.lineTo(x + w * 0.5, yb - h - 10 * scale)
        g.lineTo(x + w + 3 * scale, yb - h)
        g.closePath()
        g.fill()
        // Ventanas con marco blanco
        const nw = w > 38 * scale ? 2 : 1
        for (let k = 0; k < nw; k += 1) {
          const wx = x + (nw === 1 ? w / 2 - 5 * scale : 6 * scale + k * (w - 22 * scale))
          g.fillStyle = '#ffffff'
          g.fillRect(wx - 1.5, yb - h + 7 * scale - 1.5, 10 * scale + 3, 12 * scale + 3)
          g.fillStyle = '#28405e'
          g.fillRect(wx, yb - h + 7 * scale, 10 * scale, 12 * scale)
        }
      }
    }
  }
  hill(
    [
      [-10, 330],
      [120, 260],
      [260, 300],
      [380, 250],
      [520, 300],
      [650, 280],
    ],
    '#9c7b5a',
    0.8,
    5,
  )
  hill(
    [
      [-10, 400],
      [140, 360],
      [300, 420],
      [440, 380],
      [650, 430],
    ],
    '#7e6248',
    1.05,
    4,
  )
  // Ascensor (funicular) subiendo el cerro
  g.strokeStyle = '#3b3b40'
  g.lineWidth = 4
  g.beginPath()
  g.moveTo(400, 520)
  g.lineTo(560, 330)
  g.stroke()
  g.save()
  g.translate(480, 425)
  g.rotate(-0.87)
  g.fillStyle = '#e3392d'
  g.fillRect(-22, -16, 44, 30)
  g.fillStyle = '#ffd24a'
  g.fillRect(-22, -16, 44, 6)
  g.fillStyle = '#28405e'
  g.fillRect(-16, -6, 10, 10)
  g.fillRect(4, -6, 10, 10)
  g.restore()
  // Gaviotas
  g.strokeStyle = '#26303d'
  g.lineWidth = 3
  for (const [x, y, s] of [
    [150, 170, 1.2],
    [210, 200, 0.9],
    [260, 150, 1],
  ]) {
    g.beginPath()
    g.moveTo(x - 16 * s, y)
    g.quadraticCurveTo(x - 8 * s, y - 10 * s, x, y)
    g.quadraticCurveTo(x + 8 * s, y - 10 * s, x + 16 * s, y)
    g.stroke()
  }
}

// --- 4. Picaflor con chilcos ------------------------------------------------------------
function picaflor(g: G) {
  const bg = g.createRadialGradient(300, 300, 30, 320, 320, 480)
  bg.addColorStop(0, '#203c78')
  bg.addColorStop(1, '#0a1230')
  g.fillStyle = bg
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(41)
  for (let i = 0; i < 22; i += 1) {
    glow(g, rand() * S, rand() * S, 30 + rand() * 80, rand() > 0.5 ? '90,220,200' : '255,110,170', 0.18 + rand() * 0.15)
  }
  // Chilcos (fucsias) colgando de ramas
  const chilco = (x: number, y: number, s: number, r: number) => {
    g.save()
    g.translate(x, y)
    g.rotate(r)
    g.scale(s, s)
    g.strokeStyle = '#3d6b2e'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(0, -60)
    g.quadraticCurveTo(-6, -30, 0, 0)
    g.stroke()
    // Sépalos rojos abiertos
    for (const a of [-1.1, -0.35, 0.35, 1.1]) {
      g.save()
      g.rotate(a)
      const sg = g.createLinearGradient(0, 0, 0, 60)
      sg.addColorStop(0, '#ff3d5e')
      sg.addColorStop(1, '#b0102e')
      g.fillStyle = sg
      g.beginPath()
      g.moveTo(-6, 0)
      g.quadraticCurveTo(-10, 30, 0, 62)
      g.quadraticCurveTo(10, 30, 6, 0)
      g.fill()
      g.restore()
    }
    // Corola morada
    const pg = g.createLinearGradient(0, 4, 0, 54)
    pg.addColorStop(0, '#9b3fc9')
    pg.addColorStop(1, '#5a1a8a')
    g.fillStyle = pg
    g.beginPath()
    g.moveTo(-14, 6)
    g.quadraticCurveTo(-20, 40, -10, 54)
    g.quadraticCurveTo(0, 46, 10, 54)
    g.quadraticCurveTo(20, 40, 14, 6)
    g.closePath()
    g.fill()
    // Estambres
    g.strokeStyle = '#ffd6e4'
    g.lineWidth = 1.6
    for (const dx of [-5, -2, 2, 5]) {
      g.beginPath()
      g.moveTo(dx, 50)
      g.lineTo(dx * 1.5, 88)
      g.stroke()
      g.fillStyle = '#ffe9a8'
      g.beginPath()
      g.arc(dx * 1.5, 90, 2.4, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }
  chilco(470, 330, 1.25, 0.15)
  chilco(560, 200, 0.9, -0.1)
  chilco(400, 470, 0.95, 0.3)
  chilco(120, 500, 0.8, -0.2)
  // El picaflor, suspendido frente a la flor, de perfil mirando a la derecha
  g.save()
  g.translate(230, 300)
  // Alas: abanico de plumas hacia arriba y atrás, translúcidas por el movimiento
  for (const [rot, alpha] of [
    [-0.55, 0.35],
    [-0.3, 0.9],
  ] as const) {
    g.save()
    g.translate(-4, -20)
    g.rotate(rot)
    for (let f = 0; f < 7; f += 1) {
      g.save()
      g.rotate(-0.42 + f * 0.11)
      const wg = g.createLinearGradient(0, 0, 0, -200)
      wg.addColorStop(0, `rgba(30,150,120,${alpha})`)
      wg.addColorStop(0.6, `rgba(90,220,200,${alpha * 0.8})`)
      wg.addColorStop(1, `rgba(170,250,255,${alpha * 0.25})`)
      g.fillStyle = wg
      g.beginPath()
      g.moveTo(-9, 0)
      g.quadraticCurveTo(-14, -110, 0, -190 + f * 9)
      g.quadraticCurveTo(14, -110, 9, 0)
      g.closePath()
      g.fill()
      g.restore()
    }
    g.restore()
  }
  // Cola: plumas finas hacia abajo y atrás
  for (let k = 0; k < 5; k += 1) {
    g.save()
    g.translate(-62, 62)
    g.rotate(0.55 + k * 0.09)
    g.fillStyle = k % 2 ? '#0f5a44' : '#1a7a58'
    g.beginPath()
    g.moveTo(-5, 0)
    g.lineTo(0, 96 - Math.abs(k - 2) * 10)
    g.lineTo(5, 0)
    g.closePath()
    g.fill()
    g.restore()
  }
  // Cuerpo: pecho redondo que se afina hacia la cola
  const body = g.createLinearGradient(-60, -50, 50, 70)
  body.addColorStop(0, '#36d6ad')
  body.addColorStop(0.55, '#16875e')
  body.addColorStop(1, '#0b4a3a')
  g.fillStyle = body
  g.beginPath()
  g.moveTo(52, -40)
  g.bezierCurveTo(70, -10, 50, 40, 0, 58)
  g.bezierCurveTo(-30, 68, -58, 70, -70, 66)
  g.bezierCurveTo(-50, 50, -40, 20, -26, -8)
  g.bezierCurveTo(-10, -40, 20, -56, 52, -40)
  g.closePath()
  g.fill()
  // Vientre claro
  g.fillStyle = 'rgba(230,245,235,0.55)'
  g.beginPath()
  g.moveTo(40, 0)
  g.bezierCurveTo(40, 30, 10, 50, -20, 56)
  g.bezierCurveTo(10, 36, 26, 16, 40, 0)
  g.fill()
  // Cabeza
  g.fillStyle = '#167a58'
  g.beginPath()
  g.arc(58, -48, 24, 0, Math.PI * 2)
  g.fill()
  // Gorguera iridiscente
  const throat = g.createLinearGradient(50, -40, 80, -4)
  throat.addColorStop(0, '#ff3d5e')
  throat.addColorStop(0.5, '#ffb03a')
  throat.addColorStop(1, '#e0204a')
  g.fillStyle = throat
  g.beginPath()
  g.moveTo(80, -40)
  g.quadraticCurveTo(80, -6, 52, 2)
  g.quadraticCurveTo(48, -20, 56, -30)
  g.closePath()
  g.fill()
  // Pico largo y fino, ojo con brillo
  g.fillStyle = '#121212'
  g.beginPath()
  g.moveTo(78, -54)
  g.lineTo(200, -70)
  g.lineTo(80, -44)
  g.closePath()
  g.fill()
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(64, -54, 6, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#0a0a0a'
  g.beginPath()
  g.arc(65, -54, 3.6, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(66.5, -55.5, 1.2, 0, Math.PI * 2)
  g.fill()
  // Brillo del lomo
  g.strokeStyle = 'rgba(190,255,235,0.6)'
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(40, -62)
  g.bezierCurveTo(0, -50, -20, -20, -32, 10)
  g.stroke()
  g.restore()
}

// --- 5. Moáis bajo la Vía Láctea ---------------------------------------------------------
function moai(g: G) {
  g.fillStyle = vgrad(g, 0, S * 0.66, [
    [0, '#070b26'],
    [0.6, '#16245a'],
    [1, '#3d4f8f'],
  ])
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(53)
  // Vía Láctea: banda diagonal de polvo y estrellas
  g.save()
  g.translate(320, 220)
  g.rotate(-0.55)
  const band = g.createLinearGradient(0, -90, 0, 90)
  band.addColorStop(0, 'rgba(160,150,230,0)')
  band.addColorStop(0.5, 'rgba(210,190,255,0.28)')
  band.addColorStop(1, 'rgba(160,150,230,0)')
  g.fillStyle = band
  g.fillRect(-500, -90, 1000, 180)
  for (let i = 0; i < 900; i += 1) {
    const y = (rand() + rand() + rand() - 1.5) * 70
    g.fillStyle = `rgba(255,255,255,${0.3 + rand() * 0.6})`
    g.fillRect((rand() - 0.5) * 1000, y, 1 + rand(), 1 + rand())
  }
  g.restore()
  for (let i = 0; i < 260; i += 1) {
    const s = rand() < 0.08 ? 2.4 : 1 + rand()
    g.fillStyle = `rgba(255,255,255,${0.4 + rand() * 0.6})`
    g.beginPath()
    g.arc(rand() * S, rand() * S * 0.62, s * 0.6, 0, Math.PI * 2)
    g.fill()
  }
  // Luna llena y su reflejo
  glow(g, 520, 120, 120, '220,230,255', 0.45)
  g.fillStyle = '#f2f1e6'
  g.beginPath()
  g.arc(520, 120, 30, 0, Math.PI * 2)
  g.fill()
  // Mar
  g.fillStyle = vgrad(g, S * 0.62, S * 0.74, [
    [0, '#1d2f63'],
    [1, '#0b1638'],
  ])
  g.fillRect(0, S * 0.62, S, S * 0.12)
  g.fillStyle = 'rgba(230,235,255,0.5)'
  for (let k = 0; k < 12; k += 1) g.fillRect(500 - k * 3 + rand() * 6, S * 0.63 + k * 7, 40 + k * 6 - rand() * 20, 2)
  // Pasto del frente
  g.fillStyle = vgrad(g, S * 0.72, S, [
    [0, '#1d4a30'],
    [1, '#0e2618'],
  ])
  g.beginPath()
  g.moveTo(0, S * 0.74)
  g.quadraticCurveTo(320, S * 0.68, S, S * 0.75)
  g.lineTo(S, S)
  g.lineTo(0, S)
  g.closePath()
  g.fill()
  g.strokeStyle = 'rgba(120,180,120,0.35)'
  g.lineWidth = 1.4
  for (let i = 0; i < 500; i += 1) {
    const x = rand() * S
    const y = S * 0.76 + rand() * S * 0.24
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (rand() - 0.5) * 4, y - 4 - rand() * 8)
    g.stroke()
  }
  // Ahu: la plataforma de piedra
  g.fillStyle = '#3a3440'
  g.fillRect(70, 470, 500, 34)
  g.strokeStyle = 'rgba(0,0,0,0.35)'
  for (let x = 70; x < 570; x += 34) {
    g.beginPath()
    g.moveTo(x, 470)
    g.lineTo(x, 504)
    g.stroke()
  }
  // Moáis: cabeza larga, ceja marcada, nariz larga, orejas largas; contraluz azul de la luna
  const statue = (cx: number, base: number, s: number, pukao: boolean) => {
    g.save()
    g.translate(cx, base)
    g.scale(s, s)
    const p = new Path2D()
    p.moveTo(-46, 0)
    p.lineTo(-48, -110)
    p.lineTo(-40, -150)
    p.lineTo(-44, -230)
    p.quadraticCurveTo(-40, -270, 0, -272)
    p.quadraticCurveTo(40, -270, 44, -230)
    p.lineTo(40, -150)
    p.lineTo(48, -110)
    p.lineTo(46, 0)
    p.closePath()
    const st = g.createLinearGradient(-48, 0, 48, 0)
    st.addColorStop(0, '#8a9bc4')
    st.addColorStop(0.18, '#5e5258')
    st.addColorStop(0.7, '#3c3338')
    st.addColorStop(1, '#241e24')
    g.fillStyle = st
    g.fill(p)
    // Sombra bajo la ceja
    g.fillStyle = 'rgba(10,8,14,0.65)'
    g.beginPath()
    g.ellipse(0, -200, 36, 12, 0, 0, Math.PI * 2)
    g.fill()
    // Nariz
    g.fillStyle = 'rgba(15,12,18,0.5)'
    g.beginPath()
    g.moveTo(4, -196)
    g.lineTo(18, -146)
    g.lineTo(-6, -146)
    g.closePath()
    g.fill()
    // Labios apretados
    g.fillStyle = 'rgba(15,12,18,0.55)'
    g.fillRect(-16, -128, 32, 5)
    // Orejas
    g.fillStyle = 'rgba(15,12,18,0.4)'
    g.fillRect(-46, -210, 6, 70)
    g.fillRect(40, -210, 6, 70)
    // Brazos tallados
    g.strokeStyle = 'rgba(15,12,18,0.45)'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(-40, -90)
    g.quadraticCurveTo(-20, -30, 10, -24)
    g.moveTo(40, -90)
    g.quadraticCurveTo(26, -40, 14, -26)
    g.stroke()
    if (pukao) {
      g.fillStyle = '#7a3b2e'
      g.beginPath()
      g.ellipse(0, -276, 36, 14, 0, 0, Math.PI * 2)
      g.fill()
      g.fillRect(-34, -306, 68, 30)
      g.fillStyle = '#93503f'
      g.beginPath()
      g.ellipse(0, -306, 34, 12, 0, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }
  statue(140, 470, 0.95, false)
  statue(250, 470, 1.08, true)
  statue(370, 470, 1.02, false)
  statue(485, 470, 0.92, true)
}

// --- 6. Volcán del sur con araucarias y lupinos -----------------------------------------
function volcan(g: G) {
  g.fillStyle = vgrad(g, 0, S * 0.6, [
    [0, '#3f6fb0'],
    [0.55, '#9cc8e8'],
    [1, '#f8d8b0'],
  ])
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(67)
  glow(g, 470, 300, 220, '255,220,170', 0.45)
  // Cerros lejanos
  g.fillStyle = '#6d86ae'
  g.beginPath()
  g.moveTo(0, 360)
  g.quadraticCurveTo(140, 300, 260, 350)
  g.quadraticCurveTo(420, 320, S, 350)
  g.lineTo(S, 400)
  g.lineTo(0, 400)
  g.closePath()
  g.fill()
  // Volcán: cono perfecto, cara en sombra y cumbre nevada
  const cone = new Path2D()
  cone.moveTo(60, 400)
  cone.quadraticCurveTo(250, 220, 292, 120)
  cone.lineTo(348, 120)
  cone.quadraticCurveTo(390, 220, 580, 400)
  cone.closePath()
  const cg = g.createLinearGradient(60, 0, 580, 0)
  cg.addColorStop(0, '#61749a')
  cg.addColorStop(0.5, '#4a5a7e')
  cg.addColorStop(1, '#313c58')
  g.fillStyle = cg
  g.fill(cone)
  g.save()
  g.clip(cone)
  g.fillStyle = '#f7f9ff'
  g.beginPath()
  g.moveTo(200, 260)
  for (let x = 200; x <= 440; x += 20) g.lineTo(x, 236 + (rand() - 0.3) * 40 + Math.abs(x - 320) * 0.15)
  g.lineTo(440, 100)
  g.lineTo(200, 100)
  g.closePath()
  g.fill()
  g.fillStyle = 'rgba(150,170,210,0.5)'
  g.beginPath()
  g.moveTo(320, 110)
  g.lineTo(450, 270)
  g.lineTo(380, 260)
  g.closePath()
  g.fill()
  // Quebradas
  g.strokeStyle = 'rgba(30,36,60,0.35)'
  g.lineWidth = 2
  for (let k = 0; k < 9; k += 1) {
    const x = 250 + k * 18
    g.beginPath()
    g.moveTo(x + 20, 200)
    g.lineTo(x - 60 + k * 14, 400)
    g.stroke()
  }
  g.restore()
  // Bosque de la orilla
  g.fillStyle = '#20402e'
  for (let x = -10; x < S + 10; x += 12) {
    const h = 14 + rand() * 18
    g.beginPath()
    g.moveTo(x, 412)
    g.lineTo(x + 6, 412 - h)
    g.lineTo(x + 12, 412)
    g.closePath()
    g.fill()
  }
  g.fillRect(0, 410, S, 6)
  // Lago con el reflejo
  g.fillStyle = vgrad(g, 416, S, [
    [0, '#5c86b8'],
    [1, '#1f3f6c'],
  ])
  g.fillRect(0, 416, S, S - 416)
  g.save()
  g.globalAlpha = 0.32
  g.translate(0, 832)
  g.scale(1, -1)
  g.fillStyle = cg
  g.fill(cone)
  g.restore()
  g.strokeStyle = 'rgba(255,255,255,0.35)'
  g.lineWidth = 1.5
  for (let y = 424; y < S; y += 9) {
    g.beginPath()
    g.moveTo(rand() * 200, y)
    g.lineTo(200 + rand() * 400, y)
    g.stroke()
  }
  // Araucarias: tronco recto y ramas en pisos que se curvan hacia arriba (copa en paraguas)
  const araucaria = (x: number, base: number, h: number) => {
    g.fillStyle = '#2b1e18'
    g.fillRect(x - 5, base - h, 10, h)
    const levels = 7
    for (let l = 0; l < levels; l += 1) {
      const y = base - h + l * 22
      const reach = 40 + l * 14
      for (const side of [-1, 1]) {
        g.strokeStyle = '#1d3a26'
        g.lineWidth = 7
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(x, y + 10)
        g.quadraticCurveTo(x + side * reach * 0.6, y + 18, x + side * reach, y - 6)
        g.stroke()
        g.strokeStyle = '#3d6b3f'
        g.lineWidth = 3
        g.stroke()
      }
    }
    g.fillStyle = '#2a5233'
    g.beginPath()
    g.ellipse(x, base - h - 4, 34, 12, 0, 0, Math.PI * 2)
    g.fill()
  }
  araucaria(70, 640, 330)
  araucaria(585, 640, 290)
  // Lupinos en primer plano
  const lupino = (x: number, base: number, h: number, c: string) => {
    g.strokeStyle = '#2f5a2c'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(x, base)
    g.lineTo(x, base - h)
    g.stroke()
    for (let k = 0; k < 14; k += 1) {
      const y = base - h + k * (h * 0.045)
      const r = 3 + k * 0.32
      g.fillStyle = k % 3 === 0 ? '#ffffff' : c
      g.beginPath()
      g.arc(x - r * 0.7, y, r, 0, Math.PI * 2)
      g.arc(x + r * 0.7, y + 2, r, 0, Math.PI * 2)
      g.fill()
    }
  }
  const lup = ['#8a4fd0', '#c45bc8', '#5f6ee0', '#e07ab8']
  for (let i = 0; i < 16; i += 1) lupino(130 + rand() * 380, 640, 70 + rand() * 60, lup[Math.floor(rand() * lup.length)])
}

const DESIGNS = [condor, copihues, valparaiso, picaflor, moai, volcan]

export function createMurals(scene: THREE.Scene, walls: MuralWall[]) {
  const byDesign: THREE.BufferGeometry[][] = DESIGNS.map(() => [])
  walls.forEach((wall, i) => {
    // Diseños en rotación: dos muros vecinos nunca repiten
    const d = i % DESIGNS.length
    const geo = new THREE.PlaneGeometry(wall.w, wall.h)
    // Recorte tipo «cover»: el mural llena el muro sin deformarse
    const aspect = wall.w / wall.h
    const fu = aspect >= 1 ? 1 : aspect
    const fv = aspect >= 1 ? 1 / aspect : 1
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute
    for (let k = 0; k < uv.count; k += 1) uv.setXY(k, 0.5 + (uv.getX(k) - 0.5) * fu, 0.5 + (uv.getY(k) - 0.5) * fv)
    geo.rotateY(wall.rotY)
    geo.translate(wall.x, wall.y, wall.z)
    byDesign[d].push(geo)
  })
  const mats: THREE.MeshStandardMaterial[] = []
  byDesign.forEach((geos, d) => {
    if (!geos.length) return
    const tex = canvasTexture(S, S, (g) => {
      DESIGNS[d](g)
      weather(g, 100 + d)
    })
    // Brillo propio tenue, como las fachadas: de noche el mural se adivina, no desaparece
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.88,
      emissive: '#ffffff',
      emissiveMap: tex,
      emissiveIntensity: 0.22,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    mats.push(mat)
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat)
    mesh.receiveShadow = true
    scene.add(mesh)
  })
  return {
    update(L: Light) {
      for (const m of mats) m.emissiveIntensity = 0.06 + 0.14 * L.windows
    },
  }
}
