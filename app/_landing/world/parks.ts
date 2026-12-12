import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Light } from './palette'
import { barkTexture, canvasTexture, leafClusterTexture, mulberry32, sidewalkTexture } from './textures'

/**
 * Plazas y áreas verdes detrás de la cuadra principal: el terreno entre la
 * primera fila de edificios y las de atrás era asfalto vacío y, desde la vista
 * aérea, se veía como un estacionamiento. Ahora hay manzanas de parque (pasto,
 * senderos, setos y árboles) alternadas con plazas duras (baldosa, pileta y
 * bancas). Todo va fusionado o instanciado: pocas llamadas de dibujo.
 */

/** Franja libre entre la fila de la calle (fondo en z ≈ -12.6) y la segunda fila (frente desde z ≈ -29). */
const Z_NEAR = -13.8
const Z_FAR = -27.6
const DEPTH = Z_NEAR - Z_FAR
const ZC = (Z_NEAR + Z_FAR) / 2

const grassTexture = () =>
  canvasTexture(256, 256, (g, w, h) => {
    const rand = mulberry32(7)
    g.fillStyle = '#5d7d43'
    g.fillRect(0, 0, w, h)
    // Manchas de pasto más seco y más húmedo: el césped real nunca es parejo
    for (let i = 0; i < 70; i += 1) {
      const r = 10 + rand() * 34
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, r)
      const c = rand() > 0.5 ? '120,150,80' : '62,96,48'
      grd.addColorStop(0, `rgba(${c},0.35)`)
      grd.addColorStop(1, `rgba(${c},0)`)
      const x = rand() * w
      const y = rand() * h
      g.save()
      g.translate(x, y)
      g.fillStyle = grd
      g.fillRect(-r, -r, r * 2, r * 2)
      g.restore()
    }
    // Briznas
    for (let i = 0; i < 2600; i += 1) {
      const x = rand() * w
      const y = rand() * h
      g.strokeStyle = rand() > 0.5 ? 'rgba(150,185,105,0.45)' : 'rgba(40,70,35,0.4)'
      g.lineWidth = 1
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (rand() - 0.5) * 3, y - 2 - rand() * 4)
      g.stroke()
    }
  })

/** Plano horizontal con UV en metros: la textura conserva su escala en piezas de cualquier tamaño. */
function ground(w: number, d: number, x: number, y: number, z: number, scale: number, rotY = 0) {
  const g = new THREE.PlaneGeometry(w, d)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * w) / scale, (uv.getY(i) * d) / scale)
  g.rotateX(-Math.PI / 2)
  if (rotY) g.rotateY(rotY)
  g.translate(x, y, z)
  return g
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d)
  if (rotY) g.rotateY(rotY)
  g.translate(x, y, z)
  return g
}

export function createParks(scene: THREE.Scene, opts: { lite: boolean }) {
  const rand = mulberry32(314)
  const grassGeos: THREE.BufferGeometry[] = []
  const pavedGeos: THREE.BufferGeometry[] = []
  const curbGeos: THREE.BufferGeometry[] = []
  const hedgeGeos: THREE.BufferGeometry[] = []
  const woodGeos: THREE.BufferGeometry[] = []
  const ironGeos: THREE.BufferGeometry[] = []
  const waterGeos: THREE.BufferGeometry[] = []
  const trunkGeos: THREE.BufferGeometry[] = []
  const trees: { x: number; z: number; s: number }[] = []

  const bench = (x: number, z: number, rotY: number) => {
    const seat = box(1.6, 0.08, 0.5, 0, 0.48, 0)
    const back = box(1.6, 0.42, 0.07, 0, 0.78, -0.22)
    for (const g of [seat, back]) {
      g.rotateY(rotY)
      g.translate(x, 0, z)
      woodGeos.push(g)
    }
    for (const sx of [-0.7, 0.7]) {
      const leg = box(0.07, 0.48, 0.46, sx, 0.24, 0)
      leg.rotateY(rotY)
      leg.translate(x, 0, z)
      ironGeos.push(leg)
    }
  }
  const lamp = (x: number, z: number) => {
    const pole = new THREE.CylinderGeometry(0.05, 0.07, 3.2, 6)
    pole.translate(x, 1.6, z)
    ironGeos.push(pole)
    const head = new THREE.SphereGeometry(0.2, 10, 8)
    head.translate(x, 3.3, z)
    lampHeads.push(head)
  }
  const lampHeads: THREE.BufferGeometry[] = []

  // Manzanas a lo largo de toda la calle, con un pasaje de asfalto entre una y otra
  let kind = 0
  for (let x0 = -150; x0 < 205; ) {
    const W = 18 + Math.floor(rand() * 8)
    const cx = x0 + W / 2
    // Solera perimetral: el borde de la manzana se lee desde arriba
    curbGeos.push(box(W, 0.18, 0.25, cx, 0.09, Z_NEAR), box(W, 0.18, 0.25, cx, 0.09, Z_FAR), box(0.25, 0.18, DEPTH, x0, 0.09, ZC), box(0.25, 0.18, DEPTH, x0 + W, 0.09, ZC))

    if (kind % 3 === 1) {
      // Plaza dura: baldosa, pileta al centro, jardineras en las esquinas, bancas mirando a la pileta
      pavedGeos.push(ground(W - 0.25, DEPTH - 0.25, cx, 0.05, ZC, 2.2))
      const ring = new THREE.CylinderGeometry(2.3, 2.5, 0.5, 28, 1, true)
      ring.translate(cx, 0.25, ZC)
      curbGeos.push(ring)
      const rim = new THREE.TorusGeometry(2.35, 0.12, 6, 28)
      rim.rotateX(Math.PI / 2)
      rim.translate(cx, 0.5, ZC)
      curbGeos.push(rim)
      const pillar = new THREE.CylinderGeometry(0.22, 0.32, 1.4, 12)
      pillar.translate(cx, 0.7, ZC)
      curbGeos.push(pillar)
      const water = new THREE.CircleGeometry(2.3, 28)
      water.rotateX(-Math.PI / 2)
      water.translate(cx, 0.36, ZC)
      waterGeos.push(water)
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        const px = cx + sx * (W / 2 - 2.4)
        const pz = ZC + sz * (DEPTH / 2 - 2.3)
        grassGeos.push(ground(3.2, 3.2, px, 0.42, pz, 3))
        curbGeos.push(box(3.4, 0.4, 3.4, px, 0.2, pz))
        trees.push({ x: px, z: pz, s: 0.9 + rand() * 0.25 })
      }
      bench(cx, ZC + 3.6, Math.PI)
      bench(cx, ZC - 3.6, 0)
      bench(cx - 4.2, ZC, Math.PI / 2)
      bench(cx + 4.2, ZC, -Math.PI / 2)
      lamp(cx - W / 2 + 0.8, ZC)
      lamp(cx + W / 2 - 0.8, ZC)
    } else {
      // Parque: pasto con senderos en cruz y en diagonal, setos en el borde y árboles en cada cuarto
      grassGeos.push(ground(W - 0.25, DEPTH - 0.25, cx, 0.04, ZC, 3))
      pavedGeos.push(ground(W - 0.3, 1.6, cx, 0.07, ZC, 2.2))
      pavedGeos.push(ground(1.6, DEPTH - 0.3, cx, 0.071, ZC, 2.2))
      const diag = Math.hypot(W, DEPTH) * 0.92
      const ang = Math.atan2(DEPTH, W)
      if (kind % 3 === 2) {
        pavedGeos.push(ground(diag, 1.1, cx, 0.069, ZC, 2.2, ang))
        pavedGeos.push(ground(diag, 1.1, cx, 0.068, ZC, 2.2, -ang))
      }
      // Rotonda al centro del cruce
      const disc = new THREE.CircleGeometry(2.1, 24)
      disc.rotateX(-Math.PI / 2)
      disc.translate(cx, 0.075, ZC)
      pavedGeos.push(disc)
      const bed = new THREE.CylinderGeometry(1.1, 1.2, 0.35, 20)
      bed.translate(cx, 0.17, ZC)
      hedgeGeos.push(bed)
      // Setos a lo largo de los bordes, con una abertura donde entran los senderos
      for (const z of [Z_NEAR - 0.6, Z_FAR + 0.6]) {
        const half = (W - 2.8) / 2
        hedgeGeos.push(box(half - 0.6, 0.7, 0.6, x0 + 0.6 + (half - 0.6) / 2 + 0.3, 0.35, z))
        hedgeGeos.push(box(half - 0.6, 0.7, 0.6, x0 + W - 0.6 - (half - 0.6) / 2 - 0.3, 0.35, z))
      }
      const qx = W / 4 + 0.4
      const qz = DEPTH / 4 + 0.3
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        trees.push({ x: cx + sx * qx + (rand() - 0.5) * 1.6, z: ZC + sz * qz + (rand() - 0.5) * 0.8, s: 0.95 + rand() * 0.4 })
      }
      if (W > 21) trees.push({ x: cx + (rand() > 0.5 ? 1 : -1) * (W / 2 - 1.6), z: ZC + (rand() - 0.5) * 3, s: 0.8 + rand() * 0.3 })
      bench(cx - 2.9, ZC + 1.25, Math.PI)
      bench(cx + 2.9, ZC - 1.25, 0)
      lamp(cx - 2.2, ZC + 2.2)
      lamp(cx + 2.2, ZC - 2.2)
    }
    kind += 1
    x0 += W + 3.4
  }

  // --- Materiales y mallas ---------------------------------------------------------
  const grassTex = grassTexture()
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping
  grassTex.anisotropy = 8
  // Emisión tenue con su propia textura: de noche el pasto se lee oscuro pero verde, no un hueco negro
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    roughness: 0.95,
    emissive: '#2c4a30',
    emissiveMap: grassTex,
    emissiveIntensity: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const pavedTex = sidewalkTexture()
  pavedTex.wrapS = pavedTex.wrapT = THREE.RepeatWrapping
  const pavedMat = new THREE.MeshStandardMaterial({
    map: pavedTex,
    color: '#b3ab9e',
    roughness: 0.8,
    emissive: '#3b3f4f',
    emissiveIntensity: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#9a958c', roughness: 0.85, emissive: '#2e3242', emissiveIntensity: 0.3 })
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#4c6e3c', roughness: 0.95, emissive: '#22402a', emissiveIntensity: 0.45 })
  const woodMat = new THREE.MeshStandardMaterial({ color: '#8a6142', roughness: 0.8 })
  const ironMat = new THREE.MeshStandardMaterial({ color: '#23262c', roughness: 0.5, metalness: 0.6 })
  const waterMat = new THREE.MeshStandardMaterial({ color: '#4d7ea8', roughness: 0.08, metalness: 0.3, envMapIntensity: 1.4, emissive: '#1d3a5c', emissiveIntensity: 0.4 })
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2b0') })

  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, shadow: { cast?: boolean; receive?: boolean } = {}) => {
    if (!geos.length) return
    const m = new THREE.Mesh(mergeGeometries(geos), mat)
    m.castShadow = !!shadow.cast
    m.receiveShadow = !!shadow.receive
    scene.add(m)
  }
  add(grassGeos, grassMat, { receive: true })
  add(pavedGeos, pavedMat, { receive: true })
  add(curbGeos, stoneMat, { cast: true, receive: true })
  add(hedgeGeos, hedgeMat, { cast: true, receive: true })
  add(woodGeos, woodMat, { cast: true })
  add(ironGeos, ironMat)
  add(waterGeos, waterMat)
  add(lampHeads, lampMat)

  // --- Árboles: tronco con ramas y copa de hojas instanciadas (mismo lenguaje que los plátanos de la calle)
  const dummy = new THREE.Object3D()
  const leafMatrices: THREE.Matrix4[] = []
  const perTree = opts.lite ? 38 : 70
  for (const t of trees) {
    const trunkH = 3 * t.s
    const trunk = new THREE.CylinderGeometry(0.14 * t.s, 0.22 * t.s, trunkH, 7)
    trunk.translate(t.x, trunkH / 2, t.z)
    trunkGeos.push(trunk)
    for (let k = 0; k < 3; k += 1) {
      const a = (k / 3) * Math.PI * 2 + rand()
      const len = 1.4 * t.s
      const br = new THREE.CylinderGeometry(0.05, 0.09, len, 5)
      br.translate(0, len / 2, 0)
      br.rotateZ(Math.cos(a) * 0.65)
      br.rotateX(Math.sin(a) * 0.65)
      br.translate(t.x, trunkH * 0.85, t.z)
      trunkGeos.push(br)
    }
    const cy = trunkH + 1.4 * t.s
    for (let i = 0; i < perTree; i += 1) {
      const th = rand() * Math.PI * 2
      const ph = Math.acos(2 * rand() - 1)
      const r = Math.cbrt(rand())
      dummy.position.set(t.x + Math.sin(ph) * Math.cos(th) * 2.1 * t.s * r, cy + Math.cos(ph) * 1.6 * t.s * r, t.z + Math.sin(ph) * Math.sin(th) * 2.1 * t.s * r)
      dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI)
      const s = (1.3 + rand() * 0.8) * t.s
      dummy.scale.set(s, s, s)
      dummy.updateMatrix()
      leafMatrices.push(dummy.matrix.clone())
    }
  }
  const trunks = new THREE.Mesh(
    mergeGeometries(trunkGeos),
    new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 0.9, emissive: '#3a4566', emissiveIntensity: 0.45 }),
  )
  trunks.castShadow = true
  scene.add(trunks)
  const leafTex = leafClusterTexture()
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.75,
    color: '#93b67e',
    emissive: '#8fc887',
    emissiveMap: leafTex,
    emissiveIntensity: 0.6,
  })
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.4, 1.4), leafMat, Math.max(1, leafMatrices.length))
  leafMatrices.forEach((m, i) => leaves.setMatrixAt(i, m))
  leaves.instanceMatrix.needsUpdate = true
  leaves.castShadow = true
  scene.add(leaves)

  return {
    update(L: Light) {
      // Faroles de las plazas: apagados de día, cálidos de noche
      lampMat.color.set('#ffe2b0').multiplyScalar(0.35 + 1.8 * L.lamps)
      // De noche el pasto y los setos bajan su brillo para no verse fluorescentes
      grassMat.emissiveIntensity = 0.12 + 0.28 * L.windows
      hedgeMat.emissiveIntensity = 0.15 + 0.35 * L.windows
    },
  }
}
