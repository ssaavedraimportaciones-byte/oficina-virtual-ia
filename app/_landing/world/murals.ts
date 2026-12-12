import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Light } from './palette'
import { canvasTexture, mulberry32 } from './textures'

/**
 * Murales en los muros ciegos de la ciudad, como en Santiago y Valparaíso:
 * los costados de los edificios que asoman sobre un vecino más bajo y algunas
 * fachadas sin ventanas de la segunda fila. Seis diseños originales, pintados
 * en lienzo: copihues, cóndor sobre la cordillera, cerros de Valparaíso,
 * picaflor, una mujer con el mar en el pelo y uno geométrico.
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
  /** Número estable para elegir el diseño. */
  seed: number
}

const S = 512

/** Desgaste de pintura sobre muro: el mural no es un póster, está pintado sobre estuco. */
function weather(g: CanvasRenderingContext2D, seed: number) {
  const rand = mulberry32(seed)
  for (let i = 0; i < 1400; i += 1) {
    const s = 0.6 + rand() * 2.4
    g.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${rand() * 0.1})` : `rgba(0,0,0,${rand() * 0.12})`
    g.fillRect(rand() * S, rand() * S, s, s)
  }
  // Juntas horizontales del estuco, muy tenues
  g.strokeStyle = 'rgba(0,0,0,0.07)'
  g.lineWidth = 1
  for (let y = 40; y < S; y += 64) {
    g.beginPath()
    g.moveTo(0, y + rand() * 2)
    g.lineTo(S, y + rand() * 2)
    g.stroke()
  }
  // Pie del muro más sucio
  const foot = g.createLinearGradient(0, S * 0.8, 0, S)
  foot.addColorStop(0, 'rgba(0,0,0,0)')
  foot.addColorStop(1, 'rgba(20,16,12,0.28)')
  g.fillStyle = foot
  g.fillRect(0, S * 0.8, S, S * 0.2)
}

function copihues(g: CanvasRenderingContext2D) {
  const bg = g.createLinearGradient(0, 0, S, S)
  bg.addColorStop(0, '#1f6a6b')
  bg.addColorStop(1, '#0e3a45')
  g.fillStyle = bg
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(11)
  // Enredadera: tallos curvos
  g.strokeStyle = '#2f5a2a'
  g.lineWidth = 6
  for (let k = 0; k < 5; k += 1) {
    g.beginPath()
    g.moveTo(-20, 60 + k * 100)
    g.bezierCurveTo(140, 20 + k * 90, 300, 160 + k * 70, 540, 80 + k * 95)
    g.stroke()
  }
  // Hojas
  for (let i = 0; i < 46; i += 1) {
    g.save()
    g.translate(rand() * S, rand() * S)
    g.rotate(rand() * Math.PI * 2)
    g.fillStyle = rand() > 0.5 ? '#3f7a34' : '#2c5e2a'
    g.beginPath()
    g.ellipse(0, 0, 34, 13, 0, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = 'rgba(200,230,170,0.35)'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(-30, 0)
    g.lineTo(30, 0)
    g.stroke()
    g.restore()
  }
  // Flores: campanas alargadas colgando
  const bell = (x: number, y: number, s: number, rot: number, white: boolean) => {
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.scale(s, s)
    const body = g.createLinearGradient(-30, 0, 30, 0)
    body.addColorStop(0, white ? '#e9e2d6' : '#8f0f22')
    body.addColorStop(0.5, white ? '#fffaf0' : '#d81e36')
    body.addColorStop(1, white ? '#d9d0c0' : '#7a0c1d')
    g.fillStyle = body
    g.beginPath()
    g.moveTo(-10, 0)
    g.bezierCurveTo(-24, 30, -34, 70, -30, 100)
    g.lineTo(-14, 92)
    g.lineTo(0, 104)
    g.lineTo(14, 92)
    g.lineTo(30, 100)
    g.bezierCurveTo(34, 70, 24, 30, 10, 0)
    g.closePath()
    g.fill()
    g.strokeStyle = white ? 'rgba(160,140,120,0.5)' : 'rgba(255,170,170,0.45)'
    g.lineWidth = 2
    for (const dx of [-12, 0, 12]) {
      g.beginPath()
      g.moveTo(dx * 0.4, 8)
      g.quadraticCurveTo(dx * 1.4, 50, dx * 1.6, 96)
      g.stroke()
    }
    g.fillStyle = '#3f7a34'
    g.fillRect(-6, -10, 12, 12)
    g.restore()
  }
  const spots: [number, number, number, number, boolean][] = [
    [110, 120, 1.15, 0.2, false],
    [250, 90, 0.95, -0.15, false],
    [390, 150, 1.2, 0.1, false],
    [170, 290, 1.05, -0.25, true],
    [320, 300, 1.25, 0.18, false],
    [450, 330, 0.9, -0.1, false],
    [70, 380, 0.95, 0.12, false],
    [240, 420, 0.85, -0.05, false],
  ]
  for (const [x, y, s, r, w] of spots) bell(x, y, s, r, w)
}

function condor(g: CanvasRenderingContext2D) {
  const sky = g.createLinearGradient(0, 0, 0, S)
  sky.addColorStop(0, '#3b2a6b')
  sky.addColorStop(0.45, '#d9617a')
  sky.addColorStop(0.75, '#f6a95c')
  sky.addColorStop(1, '#f8d27a')
  g.fillStyle = sky
  g.fillRect(0, 0, S, S)
  // Sol
  g.fillStyle = '#ffe9a8'
  g.beginPath()
  g.arc(360, 300, 70, 0, Math.PI * 2)
  g.fill()
  // Cordillera en capas, con nieve
  const ridge = (base: number, amp: number, color: string, snow: boolean, seed: number) => {
    const rand = mulberry32(seed)
    const pts: [number, number][] = []
    for (let x = -20; x <= S + 20; x += 32) pts.push([x, base - rand() * amp])
    g.fillStyle = color
    g.beginPath()
    g.moveTo(-20, S)
    for (const [x, y] of pts) g.lineTo(x, y)
    g.lineTo(S + 20, S)
    g.closePath()
    g.fill()
    if (!snow) return
    g.fillStyle = 'rgba(255,255,255,0.85)'
    for (let i = 1; i < pts.length - 1; i += 1) {
      const [x, y] = pts[i]
      if (y > pts[i - 1][1] || y > pts[i + 1][1]) continue
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - 16, y + 22)
      g.lineTo(x - 4, y + 16)
      g.lineTo(x + 6, y + 24)
      g.lineTo(x + 16, y + 20)
      g.closePath()
      g.fill()
    }
  }
  ridge(380, 120, '#6b5a9a', true, 3)
  ridge(430, 70, '#4a3d74', false, 5)
  ridge(480, 40, '#2c2448', false, 9)
  // Cóndor: alas abiertas con plumas como dedos y collar blanco
  g.save()
  g.translate(220, 180)
  g.fillStyle = '#16121c'
  for (const side of [-1, 1]) {
    g.beginPath()
    g.moveTo(0, 0)
    g.bezierCurveTo(side * 60, -40, side * 140, -30, side * 200, -10)
    for (let f = 0; f < 6; f += 1) {
      const fx = side * (200 - f * 14)
      g.lineTo(fx + side * 18, 4 + f * 6)
      g.lineTo(fx, 2 + f * 6)
    }
    g.bezierCurveTo(side * 100, 40, side * 40, 30, 0, 22)
    g.closePath()
    g.fill()
    // Plumas blancas del ala
    g.fillStyle = 'rgba(235,235,240,0.8)'
    g.beginPath()
    g.moveTo(side * 40, 12)
    g.bezierCurveTo(side * 80, 0, side * 120, 6, side * 150, 16)
    g.lineTo(side * 110, 24)
    g.closePath()
    g.fill()
    g.fillStyle = '#16121c'
  }
  g.beginPath()
  g.ellipse(0, 18, 22, 36, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#f4f1ea'
  g.beginPath()
  g.ellipse(0, -10, 16, 8, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#c9837a'
  g.beginPath()
  g.arc(0, -22, 9, 0, Math.PI * 2)
  g.fill()
  g.restore()
}

function valparaiso(g: CanvasRenderingContext2D) {
  const sky = g.createLinearGradient(0, 0, 0, S)
  sky.addColorStop(0, '#7cc6e6')
  sky.addColorStop(1, '#e9f4f2')
  g.fillStyle = sky
  g.fillRect(0, 0, S, S)
  g.fillStyle = '#ffd25a'
  g.beginPath()
  g.arc(420, 80, 46, 0, Math.PI * 2)
  g.fill()
  // Mar
  g.fillStyle = '#1f6fa3'
  g.fillRect(0, 420, S, 92)
  g.strokeStyle = 'rgba(255,255,255,0.6)'
  g.lineWidth = 3
  for (let y = 436; y < S; y += 18) {
    g.beginPath()
    for (let x = 0; x <= S; x += 24) g.quadraticCurveTo(x + 6, y - 6, x + 12, y)
    g.stroke()
  }
  // Cerro y casas de colores escalonadas
  g.fillStyle = '#8a6b4c'
  g.beginPath()
  g.moveTo(0, 430)
  g.quadraticCurveTo(220, 120, S, 260)
  g.lineTo(S, 430)
  g.closePath()
  g.fill()
  const colors = ['#e94f37', '#f6bd38', '#3cb4a8', '#5f6fd6', '#f28fb0', '#7bc24a', '#ffffff', '#f08a24']
  const rand = mulberry32(21)
  for (let row = 0; row < 6; row += 1) {
    const y = 410 - row * 42
    const x0 = 10 + row * 34
    for (let x = x0; x < S - 10; x += 54 + rand() * 14) {
      const h = 36 + rand() * 18
      const w = 42 + rand() * 10
      if (y - h < 140 + (x - 250) * (x - 250) * 0.0016) continue
      g.fillStyle = colors[Math.floor(rand() * colors.length)]
      g.fillRect(x, y - h, w, h)
      g.fillStyle = '#7b3b2b'
      g.beginPath()
      g.moveTo(x - 4, y - h)
      g.lineTo(x + w / 2, y - h - 14)
      g.lineTo(x + w + 4, y - h)
      g.closePath()
      g.fill()
      g.fillStyle = 'rgba(30,40,60,0.75)'
      g.fillRect(x + 8, y - h + 10, 10, 12)
      g.fillRect(x + w - 18, y - h + 10, 10, 12)
    }
  }
  // Gaviotas
  g.strokeStyle = '#2a3442'
  g.lineWidth = 3
  for (const [x, y] of [
    [120, 90],
    [170, 120],
    [230, 80],
  ]) {
    g.beginPath()
    g.moveTo(x - 14, y)
    g.quadraticCurveTo(x - 7, y - 8, x, y)
    g.quadraticCurveTo(x + 7, y - 8, x + 14, y)
    g.stroke()
  }
}

function picaflor(g: CanvasRenderingContext2D) {
  g.fillStyle = '#14234a'
  g.fillRect(0, 0, S, S)
  const rand = mulberry32(33)
  for (let i = 0; i < 18; i += 1) {
    g.fillStyle = `rgba(${rand() > 0.5 ? '80,200,190' : '255,120,160'},${0.12 + rand() * 0.15})`
    g.beginPath()
    g.arc(rand() * S, rand() * S, 20 + rand() * 60, 0, Math.PI * 2)
    g.fill()
  }
  // Flores fucsia colgantes
  const fuchsia = (x: number, y: number, s: number) => {
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    g.fillStyle = '#e0306f'
    for (const r of [-0.6, 0, 0.6]) {
      g.save()
      g.rotate(r)
      g.beginPath()
      g.ellipse(0, -30, 12, 34, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
    g.fillStyle = '#7a2fa0'
    g.beginPath()
    g.ellipse(0, 12, 18, 22, 0, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#ffd1e0'
    g.lineWidth = 2
    for (const dx of [-6, 0, 6]) {
      g.beginPath()
      g.moveTo(dx, 26)
      g.lineTo(dx * 1.4, 56)
      g.stroke()
    }
    g.restore()
  }
  fuchsia(390, 330, 1.4)
  fuchsia(450, 200, 0.9)
  fuchsia(330, 450, 0.8)
  // Picaflor de triángulos
  g.save()
  g.translate(200, 230)
  const tri = (pts: number[], c: string) => {
    g.fillStyle = c
    g.beginPath()
    g.moveTo(pts[0], pts[1])
    g.lineTo(pts[2], pts[3])
    g.lineTo(pts[4], pts[5])
    g.closePath()
    g.fill()
  }
  // Alas
  tri([0, 0, -150, -150, -40, -10], '#2bb59a')
  tri([-40, -10, -150, -150, -110, -40], '#1d8c78')
  tri([10, -10, 60, -190, 80, -20], '#4fd3b8')
  tri([60, -190, 80, -20, 110, -120], '#2bb59a')
  // Cuerpo y cabeza
  tri([-30, 0, 60, -20, 40, 70], '#2d9b5a')
  tri([-30, 0, 40, 70, -10, 110], '#1f7a46')
  tri([40, 70, -10, 110, 20, 160], '#156038')
  tri([60, -20, 120, -50, 90, 20], '#e8452c')
  tri([90, 20, 60, -20, 40, 70], '#c22f1e')
  tri([120, -50, 150, -40, 110, -10], '#2d9b5a')
  // Pico largo
  tri([140, -44, 260, -10, 140, -34], '#1a1a1a')
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(122, -38, 6, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#111'
  g.beginPath()
  g.arc(123, -38, 3, 0, Math.PI * 2)
  g.fill()
  g.restore()
}

function mujerMar(g: CanvasRenderingContext2D) {
  g.fillStyle = '#f4c24a'
  g.fillRect(0, 0, S, S)
  // Pelo hecho de olas de colores que cruzan el muro
  const waves = ['#1d4e89', '#2a7ab8', '#3fb0c9', '#7fd6d0', '#f08a5d', '#e2504c']
  waves.forEach((c, i) => {
    g.fillStyle = c
    g.beginPath()
    const y0 = 90 + i * 52
    g.moveTo(170, y0)
    for (let x = 170; x <= S + 40; x += 60) g.quadraticCurveTo(x + 30, y0 - 40 + (i % 2) * 20, x + 60, y0)
    g.lineTo(S + 40, y0 + 60)
    for (let x = S + 40; x >= 170; x -= 60) g.quadraticCurveTo(x - 30, y0 + 90, x - 60, y0 + 60)
    g.closePath()
    g.fill()
  })
  // Rostro de perfil mirando a la izquierda
  g.fillStyle = '#7a3e2e'
  g.beginPath()
  g.moveTo(230, 70)
  g.bezierCurveTo(170, 70, 140, 120, 140, 170)
  g.lineTo(108, 228)
  g.lineTo(140, 236)
  g.bezierCurveTo(130, 256, 138, 270, 150, 274)
  g.bezierCurveTo(140, 290, 150, 306, 170, 306)
  g.bezierCurveTo(176, 330, 190, 350, 230, 352)
  g.lineTo(240, 470)
  g.lineTo(330, 470)
  g.bezierCurveTo(300, 380, 320, 300, 300, 230)
  g.bezierCurveTo(290, 140, 280, 80, 230, 70)
  g.closePath()
  g.fill()
  // Ojo cerrado y labios
  g.strokeStyle = '#2a120c'
  g.lineWidth = 4
  g.beginPath()
  g.arc(180, 178, 16, 0.2, Math.PI - 0.6)
  g.stroke()
  g.fillStyle = '#c4413a'
  g.beginPath()
  g.ellipse(150, 286, 12, 6, -0.2, 0, Math.PI * 2)
  g.fill()
  // Flor en el pelo
  g.save()
  g.translate(300, 110)
  g.fillStyle = '#ffffff'
  for (let k = 0; k < 6; k += 1) {
    g.rotate(Math.PI / 3)
    g.beginPath()
    g.ellipse(0, -22, 11, 22, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#f4c24a'
  g.beginPath()
  g.arc(0, 0, 11, 0, Math.PI * 2)
  g.fill()
  g.restore()
}

function geometrico(g: CanvasRenderingContext2D) {
  const cols = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#073b4c', '#f78c6b']
  const rand = mulberry32(55)
  const cell = 128
  for (let y = 0; y < S; y += cell) {
    for (let x = 0; x < S; x += cell) {
      g.fillStyle = cols[Math.floor(rand() * cols.length)]
      g.fillRect(x, y, cell, cell)
      g.fillStyle = cols[Math.floor(rand() * cols.length)]
      const k = Math.floor(rand() * 4)
      g.beginPath()
      if (k === 0) {
        g.arc(x + cell / 2, y + cell / 2, cell * 0.38, 0, Math.PI * 2)
      } else if (k === 1) {
        g.moveTo(x, y + cell)
        g.lineTo(x + cell, y)
        g.lineTo(x + cell, y + cell)
      } else if (k === 2) {
        g.arc(x, y + cell, cell, -Math.PI / 2, 0)
        g.lineTo(x, y + cell)
      } else {
        for (let s = 0; s < 4; s += 1) g.rect(x, y + s * 32 + 8, cell, 14)
      }
      g.closePath()
      g.fill()
    }
  }
  // Una figura grande encima que une las celdas
  g.strokeStyle = '#fdfcdc'
  g.lineWidth = 14
  g.beginPath()
  g.arc(S / 2, S / 2, 150, 0, Math.PI * 2)
  g.stroke()
  g.fillStyle = 'rgba(253,252,220,0.9)'
  g.beginPath()
  g.moveTo(S / 2, S / 2 - 90)
  g.lineTo(S / 2 + 78, S / 2 + 45)
  g.lineTo(S / 2 - 78, S / 2 + 45)
  g.closePath()
  g.fill()
}

const DESIGNS = [copihues, condor, valparaiso, picaflor, mujerMar, geometrico]

export function createMurals(scene: THREE.Scene, walls: MuralWall[]) {
  const byDesign: THREE.BufferGeometry[][] = DESIGNS.map(() => [])
  walls.forEach((wall, i) => {
    // Diseño por muro, sin repetir el del muro anterior
    const d = (Math.floor(wall.seed * DESIGNS.length) + i) % DESIGNS.length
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
      roughness: 0.9,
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
      for (const m of mats) m.emissiveIntensity = 0.06 + 0.2 * L.windows
    },
  }
}
