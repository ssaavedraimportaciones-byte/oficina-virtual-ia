import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { bus as Bus } from '../bus'
import { ANA, OWNER, ROJAS, createCity, type Emitter } from './city'
import { createParks } from './parks'
import { getDevice } from './device'
import { adaptMaterials, applyFastShading } from './fast'
import { createDental } from './dental'
import { lightAt } from './palette'
import { sampleRig, timeOfDay } from './rig'
import { createFoodTruck } from './foodtruck'
import { createShop } from './shop'
import { createSky } from './sky'
import { createStory } from './story'
import { createStreet } from './street'
import { configureTextures, glowTexture } from './textures'
import { createTrail } from './trail'

/** Cuánto sube la luz de relleno cuando no hay mapa de entorno (calibrado contra la versión completa). */
const FAST_FILL = 1.7
/** Fuerza del resplandor por luz en equipos débiles. */
const GLOW = 0.16

/**
 * El mundo de la landing: una cuadra de Santiago y la calle que sigue, de la
 * noche al amanecer, al día y de vuelta a la noche. Un solo renderer y una
 * sola escena para toda la página; el scroll (vía `bus`) decide el plano.
 */
export async function createWorld(canvas: HTMLCanvasElement, bus: typeof Bus): Promise<() => void> {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  const device = getDevice()
  const { tier, lite } = device
  // Equipo débil: luz simple y dibujo directo a la pantalla, sin pasadas de post-proceso (ver fast.ts).
  const fast = tier === 'low'
  if (fast) applyFastShading()
  // El CSS también se adapta: en equipos que no son fuertes se apagan los efectos que más pesan sobre el lienzo.
  document.documentElement.dataset.perf = tier

  // Los letreros se pintan con las fuentes de la página: esperarlas.
  try {
    await Promise.all([
      document.fonts.load('800 100px "Archivo Variable"'),
      document.fonts.load('600 100px "Fraunces Variable"'),
      document.fonts.load('italic 600 100px "Fraunces Variable"'),
    ])
  } catch {
    // Sin las fuentes, los letreros usan las del sistema.
  }
  bus.load = 0.2

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: fast || !lite, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = THREE.PCFShadowMap
  // Texturas al doble de resolución y con el filtrado máximo de la tarjeta: fachadas,
  // calle y letreros nítidos también de reojo. En celulares, resolución normal (memoria) y menos
  // filtrado: a 16x era casi la mitad del costo del cuadro en una GPU de entrada.
  configureTextures({ scale: lite ? 1 : 2, anisotropy: Math.min(renderer.capabilities.getMaxAnisotropy(), fast ? 2 : lite ? 4 : 16) })
  // De cerca a lejos: lo tapado se descarta antes de calcular su color (three agrupa por material primero).
  if (fast) renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id)

  // Si la tarjeta de video pierde el contexto (poca memoria), no se queda negro: se recupera y baja un escalón.
  let contextLost = false
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    contextLost = true
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    onRestored()
  })
  let onRestored = () => {}

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2('#0a1122', 0.005)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.3, 2600)
  scene.add(camera)

  // --- El mundo ----------------------------------------------------------------
  const sky = createSky(scene, { lite })
  const city = createCity(scene, { lite, soft: fast, reserved: [ANA, OWNER, ROJAS].map((p) => ({ x: p.x, y: p.y })) })
  const parks = createParks(scene, { lite })
  const shop = createShop(scene)
  const story = createStory(scene, shop.door)
  const street = createStreet(scene)
  // El carro es liviano (pocas mallas y texturas pintadas): va también en celulares
  const foodTruck = createFoodTruck(scene)
  const dental = createDental(scene)
  if (process.env.NODE_ENV !== 'production') Object.assign(window as unknown as Record<string, unknown>, { __zvScene: scene, __zvCam: camera })
  bus.load = 0.5

  const hemi = new THREE.HemisphereLight('#4d6aa8', '#1a1410', 0.55)
  scene.add(hemi)
  const key = new THREE.DirectionalLight('#8fa6e8', 0.5)
  key.shadow.mapSize.set(lite ? 2048 : 4096, lite ? 2048 : 4096)
  key.shadow.camera.left = -38
  key.shadow.camera.right = 38
  key.shadow.camera.top = 38
  key.shadow.camera.bottom = -38
  key.shadow.camera.near = 1
  key.shadow.camera.far = 220
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.04
  scene.add(key, key.target)

  // Calima del sol: el velo de luz que en equipos fuertes sale del post-proceso
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffeccc', transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending }))
  haze.scale.setScalar(420)
  haze.renderOrder = 5
  haze.visible = false
  if (fast) scene.add(haze)

  // Mapa de entorno: lo que reflejan vidrios, autos y charcos. Se regenera cuando cambia la hora.
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), sky.material)
  envScene.add(envDome)
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: '#0b0d12' }))
  envGround.rotation.x = -Math.PI / 2
  envGround.position.y = -2
  envScene.add(envGround)
  const envLamps: THREE.Mesh[] = []
  for (let i = 0; i < 10; i += 1) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc27a').multiplyScalar(4) }))
    const a = (i / 10) * Math.PI * 2
    m.position.set(Math.cos(a) * 40, 6, Math.sin(a) * 40)
    envScene.add(m)
    envLamps.push(m)
  }
  let envTod = -99
  let envRT: THREE.WebGLRenderTarget | null = null
  const updateEnv = (tod: number, lamps: number) => {
    // Sin mapa de entorno en equipos débiles: regenerarlo daba un tirón en cada cambio de hora del recorrido
    if (fast) return
    if (Math.abs(tod - envTod) < 0.12) return
    envTod = tod
    envLamps.forEach((m) => (m.visible = lamps > 0.1))
    const rt = pmrem.fromScene(envScene, 0.02, 0.1, 200)
    envRT?.dispose()
    envRT = rt
    scene.environment = rt.texture
  }

  // --- Lluvia ----------------------------------------------------------------------
  const dropCount = lite ? 1400 : 3200
  const dropPos = new Float32Array(dropCount * 6)
  const dropTip = new Float32Array(dropCount * 2)
  const dropRand = new Float32Array(dropCount * 2)
  for (let i = 0; i < dropCount; i += 1) {
    const x = (Math.random() - 0.5) * 70
    const y = Math.random() * 26
    const z = -12 + Math.random() * 46
    const r = Math.random()
    dropPos.set([x, y, z, x, y, z], i * 6)
    dropTip.set([0, 1], i * 2)
    dropRand.set([r, r], i * 2)
  }
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3))
  rainGeo.setAttribute('aTip', new THREE.BufferAttribute(dropTip, 1))
  rainGeo.setAttribute('aRand', new THREE.BufferAttribute(dropRand, 1))
  const rainUniforms = { uTime: { value: 0 }, uIntensity: { value: 0 }, uH: { value: 26 }, uOrigin: { value: new THREE.Vector3() } }
  const rain = new THREE.LineSegments(
    rainGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: rainUniforms,
      vertexShader: /* glsl */ `
        attribute float aTip; attribute float aRand;
        uniform float uTime; uniform float uIntensity; uniform float uH; uniform vec3 uOrigin;
        varying float vA;
        void main() {
          float y = mod(position.y - uTime * (16.0 + aRand * 8.0), uH);
          vec3 p = vec3(position.x + uOrigin.x + y * 0.07, y + aTip * 0.9, position.z);
          vA = step(aRand, uIntensity) * (0.12 + 0.28 * aRand);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() { gl_FragColor = vec4(0.72, 0.8, 1.0, vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  rain.frustumCulled = false
  scene.add(rain)

  // --- Pelusas del plátano oriental: en primavera flotan por todo Santiago ---------
  const fluffCount = lite ? 140 : 320
  const fluffPos = new Float32Array(fluffCount * 3)
  const fluffSeed = new Float32Array(fluffCount)
  for (let i = 0; i < fluffCount; i += 1) {
    fluffPos.set([(Math.random() - 0.5) * 40, Math.random() * 12, (Math.random() - 0.5) * 30], i * 3)
    fluffSeed[i] = Math.random()
  }
  const fluffGeo = new THREE.BufferGeometry()
  fluffGeo.setAttribute('position', new THREE.BufferAttribute(fluffPos, 3))
  fluffGeo.setAttribute('aSeed', new THREE.BufferAttribute(fluffSeed, 1))
  const fluffUniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uPx: { value: 1 }, uLight: { value: 1 }, uColor: { value: new THREE.Color('#fff2d6') } }
  const fluff = new THREE.Points(
    fluffGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: fluffUniforms,
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime; uniform vec3 uCenter; uniform float uPx;
        varying float vA;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.3 + aSeed * 20.0) * 1.2 + uTime * 0.25;
          p.y += sin(uTime * 0.45 + aSeed * 13.0) * 0.6 - uTime * 0.04;
          p.z += cos(uTime * 0.27 + aSeed * 9.0) * 1.0;
          // Caja que acompaña a la cámara: siempre hay pelusas cerca
          p = uCenter + mod(p - uCenter + vec3(20.0, 6.0, 15.0), vec3(40.0, 12.0, 30.0)) - vec3(20.0, 6.0, 15.0);
          p.y = max(p.y, 0.3);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = smoothstep(32.0, 6.0, -mv.z) * (0.35 + aSeed * 0.5);
          gl_PointSize = (1.4 + aSeed * 2.2) * uPx * (10.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLight; uniform vec3 uColor; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(uColor, smoothstep(0.5, 0.1, d) * vA * uLight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  fluff.frustumCulled = false
  scene.add(fluff)

  // --- Reflejos en la calle mojada --------------------------------------------------
  // Cada luz tiene un reflejo estirado sobre el asfalto: se ubica donde el rayo de la
  // cámara hacia la luz espejada (bajo el suelo) corta la calle.
  const glow = glowTexture()
  const emitters: Emitter[] = [...city.emitters, ...shop.emitters, ...story.emitters, ...street.emitters]
  const reflections = emitters.map((e) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: e.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    s.renderOrder = 1
    scene.add(s)
    return { e, s }
  })
  // Resplandor alrededor de cada luz: en equipos fuertes lo hace el post-proceso (bloom); acá, una
  // imagen liviana por luz.
  const glows = fast
    ? emitters.map((e) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: e.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
        s.position.copy(e.pos)
        s.position.z += 0.5
        s.scale.setScalar(e.size * 2.4)
        scene.add(s)
        return { e, s }
      })
    : []
  // El brillo ancho de los dos faroles cercanos sobre el asfalto mojado (en equipos fuertes sale del relieve de la calle).
  const sheens = fast
    ? city.emitters.slice(1, 3).map((e) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffa64d', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
        s.renderOrder = 1
        scene.add(s)
        return { e, s }
      })
    : []
  const mirrored = new THREE.Vector3()
  const rayDir = new THREE.Vector3()
  const REFLECT_MAX_DIST = 28
  const REFLECT_MIN_SIZE = 0.06
  const updateReflections = (wet: number) => {
    for (const { e, s } of reflections) {
      const level = e.level() * wet
      if (level < 0.02) {
        s.visible = false
        continue
      }
      mirrored.set(e.pos.x, -e.pos.y, e.pos.z)
      rayDir.subVectors(mirrored, camera.position)
      const k = (0.03 - camera.position.y) / rayDir.y
      if (!(k > 0) || k > 1) {
        s.visible = false
        continue
      }
      s.position.copy(camera.position).addScaledVector(rayDir, k)
      const ratio = k // la distancia al punto en el suelo vs. a la luz espejada
      s.scale.set(e.size * ratio * 0.9, e.size * ratio * 2.8, 1)
      // Solo luces cercanas y de un tamaño visible: las lejanas (o tapadas por un
      // edificio) se proyectaban igual y, en pantallas nítidas, quedaban como una
      // lluvia de puntitos de colores bajo la vitrina que no correspondía a nada.
      const dist = camera.position.distanceTo(e.pos)
      const onScreen = s.scale.x / Math.max(1, camera.position.distanceTo(s.position))
      if (dist > REFLECT_MAX_DIST || onScreen < REFLECT_MIN_SIZE) {
        s.visible = false
        continue
      }
      s.visible = true
      s.material.opacity = Math.min(0.75, level * 0.55)
    }
  }

  // --- Estela del mouse --------------------------------------------------------------
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const trail = fine && !calm ? createTrail(camera, { count: 190 }) : null

  // --- Anclas del DOM: rótulos y burbujas que siguen a la escena ------------------
  const anchorPoints: Record<string, THREE.Vector3> = { ...story.labels, ...street.anchors }
  const anchorEls = Array.from(document.querySelectorAll<HTMLElement>('[data-anchor]'))
  const flightEls = new Map(Array.from(document.querySelectorAll<HTMLElement>('[data-flight]')).map((el) => [el.dataset.flight!, el]))
  const proj = new THREE.Vector3()
  const setAnchor = (el: HTMLElement, p: THREE.Vector3, hideOff: boolean) => {
    proj.copy(p).project(camera)
    const x = (proj.x * 0.5 + 0.5) * width
    const y = (-proj.y * 0.5 + 0.5) * height
    el.style.setProperty('--ax', `${x.toFixed(1)}px`)
    el.style.setProperty('--ay', `${y.toFixed(1)}px`)
    if (hideOff) {
      const keep = el.dataset.keepout
      // Los rótulos con zona prohibida tampoco se dejan cortar contra el borde
      let off = proj.z > 1 || Math.abs(proj.x) > (keep ? 0.84 : 0.98) || Math.abs(proj.y) > 0.92
      // …ni pisan la columna de texto (diagramación ancha, ver landing.css)
      if (!off && keep && width >= 900 && (keep === 'right' ? x > width * 0.5 : x < width * 0.5)) off = true
      const state = off ? 'true' : 'false'
      if (el.dataset.off !== state) el.dataset.off = state
    }
  }

  // --- Mouse sobre la escena ------------------------------------------------------------
  const raycaster = new THREE.Raycaster()
  const proxies = [...story.proxies, ...street.proxies]
  const pointer = { x: 0, y: 0, nx: 0, ny: 0, sx: 0, sy: 0, inside: false }
  const onPointer = (e: PointerEvent) => {
    pointer.nx = (e.clientX / window.innerWidth) * 2 - 1
    pointer.ny = -((e.clientY / window.innerHeight) * 2 - 1)
    pointer.x = pointer.nx
    pointer.y = -pointer.ny
    pointer.inside = true
  }
  const onLeave = () => {
    pointer.inside = false
  }
  if (fine) {
    window.addEventListener('pointermove', onPointer, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
  }

  // --- Post-proceso -----------------------------------------------------------------
  let composer: EffectComposer | null = null
  let bloom: UnrealBloomPass | null = null
  let grade: ShaderPass | null = null
  let smaa: SMAAPass | null = null
  // En celulares también hay post-proceso: el grado de lente es una sola pasada y le da el carácter
  // de cine. El brillo (bloom) sí depende del equipo. En los débiles no hay ninguna: con pantallas de
  // 2500 px cada pasada cuesta casi lo mismo que la escena, y el color ya sale del material.
  if (!fast) {
    // Con post-proceso el antialias del canvas no cuenta (la imagen se dibuja en un buffer propio):
    // los bordes se suavizan al final con SMAA, que casi no usa memoria de video. El multimuestreo
    // (MSAA) en un buffer de 16 bits a 2x agotaba la tarjeta gráfica y dejaba la pantalla en negro.
    composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.8, 0.84)
    composer.addPass(bloom)
    // Grado final "de lente", en espacio lineal (antes del tonemap): la imagen
    // no sale de un render 3D plano, sino con el carácter de una toma de cámara:
    // aberración cromática hacia los bordes, viñeta y un grano filmico vivo.
    grade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uAmount: { value: 1 }, // 0 = sin grado (lo baja el gobernador si hace falta)
        uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime; uniform float uAmount; uniform vec2 uTexel;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 c = vUv - 0.5;
          float r2 = dot(c, c);
          // Aberración cromática: los canales se separan hacia la orilla.
          float a = 0.0018 * uAmount * r2;
          vec3 col;
          col.r = texture2D(tDiffuse, vUv - c * a).r;
          col.g = texture2D(tDiffuse, vUv).g;
          col.b = texture2D(tDiffuse, vUv + c * a).b;
          // Nitidez: máscara de enfoque suave y acotada (no hace halos en las luces).
          vec3 blur = (texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb
                     + texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb) * 0.25;
          col += clamp(col - blur, vec3(-0.07), vec3(0.07)) * 0.4 * uAmount;
          col = max(col, vec3(0.0));
          // Color: un poco más de saturación (el render sale apagado bajo la
          // niebla) y tono partido de cine: sombras hacia el azul de la noche,
          // luces hacia el ámbar de los faroles.
          float l0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(l0), col, 1.0 + 0.2 * uAmount);
          vec3 tint = mix(vec3(0.94, 0.98, 1.08), vec3(1.05, 1.0, 0.93), smoothstep(0.02, 0.45, l0));
          col *= mix(vec3(1.0), tint, uAmount);
          // Viñeta suave en las esquinas.
          float vig = smoothstep(1.15, 0.2, r2 * 1.9);
          col *= mix(1.0, vig, 0.5 * uAmount);
          // Grano filmico, se mueve cada cuadro. Ponderado por luz: casi nada en
          // las sombras profundas (donde el tonemap lo exagera) y sutil en el resto.
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          float g = hash(vUv * vec2(1920.0, 1080.0) + fract(uTime) * 100.0);
          col += (g - 0.5) * 0.013 * uAmount * smoothstep(0.03, 0.5, luma);
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }`,
    })
    composer.addPass(grade)
    composer.addPass(new OutputPass())
    if (!lite) {
      smaa = new SMAAPass()
      composer.addPass(smaa)
    }
  }

  let width = 1
  let height = 1
  // En desarrollo se puede fijar la calidad (para capturas en un navegador sin GPU).
  const dev = process.env.NODE_ENV !== 'production' ? (window as unknown as { __zvQuality?: number; __zvShadows?: boolean }) : {}
  // Escalones de calidad (el gobernador baja de a uno si el equipo no da la talla):
  //   3 completo · 2 sin sombras y menos resolución · 1 sin brillo · 0 resolución mínima.
  // El grado de cine (grano, viñeta, aberración) se mantiene en todos.
  // ?q=3 fija la calidad máxima y apaga el gobernador (para comparar o probar en equipos lentos)
  const forced = Number(new URLSearchParams(window.location.search).get('q'))
  const pinned = Number.isFinite(forced) && forced >= 1 && forced <= 3 ? forced : undefined
  // En la visita anterior ya se midió este equipo: se parte del escalón que le acomodó.
  const memoryKey = `zv-calidad:${tier}`
  const remembered = (() => {
    try {
      const v = Number(localStorage.getItem(memoryKey) ?? NaN)
      return Number.isInteger(v) && v >= -1 && v <= 3 ? v : undefined
    } catch {
      return undefined
    }
  })()
  // (Uno más arriba: si aquella vez fue un tropiezo puntual, se recupera; si no, baja en un segundo.)
  const first = fast ? 1 : 3
  let quality = pinned ?? dev.__zvQuality ?? (remembered === undefined ? first : Math.min(3, fast ? remembered : remembered + 1))
  // Toma nítida: con el recorrido quieto, un equipo débil dibuja una vez a la resolución de su pantalla y
  // la deja fija. En movimiento va liviano; la vista solo nota el detalle cuando se detiene.
  let sharp = false
  let sharpBudget = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) > 4 ? 4e6 : 2.4e6
  // Hasta dónde puede bajar: en computadores no menos de 1 (se vería borroso en una pantalla grande);
  // en táctiles la nitidez del texto no cambia, y un fondo algo más suave es mejor que uno trabado.
  const floor = lite ? -1 : 1
  const applyQuality = () => {
    // Al volver a subir también se reencienden las sombras (antes solo se apagaban).
    renderer.shadowMap.enabled = quality >= 3 && !lite && (dev as { __zvShadows?: boolean }).__zvShadows !== false
    // El suavizado de bordes se mantiene también en el escalón 1: sin él los bordes se ven dentados
    if (smaa) smaa.enabled = quality >= 1
    if (bloom) bloom.enabled = quality >= 2 && !lite
  }
  if (dev.__zvShadows === false) renderer.shadowMap.enabled = false
  applyQuality()
  onRestored = () => {
    quality = Math.max(floor, Math.min(quality - 1, 2))
    sharpBudget = Math.max(1.4e6, sharpBudget * 0.6)
    applyQuality()
    resize()
    // Al perder el contexto el bucle se detuvo: sin esto la escena quedaba congelada para siempre
    start()
  }
  let tall = false
  let sizedKey = ''
  const resize = () => {
    width = canvas.clientWidth || window.innerWidth
    height = canvas.clientHeight || window.innerHeight
    // Tope de resolución según el equipo: un Mac o iPad fuerte dibuja a resolución nativa (2x), un equipo
    // medio a 1,5x y uno débil a 1,25x. El celular se queda un escalón más abajo (pantalla chica, batería).
    const baseCap = device.phone ? (tier === 'high' ? 1.6 : 1.25) : tier === 'high' ? 2 : tier === 'mid' ? 1.5 : 1.25
    const cap =
      quality >= 3 ? baseCap : quality === 2 ? Math.min(baseCap, lite ? 1.1 : 1.25) : quality === 1 ? Math.min(baseCap, 1) : quality === 0 ? 0.8 : 0.62
    // Presupuesto de píxeles: lo que la GPU puede mover por cuadro. Una tablet con pantalla grande tenía hasta
    // 7 veces los píxeles de un celular con una GPU peor; ahora el presupuesto lo pone la capacidad del equipo,
    // y también protege la memoria de video (que es lo que deja la pantalla en negro).
    const tierBudget = tier === 'high' ? (device.phone ? 2.6e6 : 7e6) : tier === 'mid' ? 2.8e6 : 1.5e6
    const budget = quality >= 3 ? tierBudget : Math.min(tierBudget, 2.6e6)
    const native = window.devicePixelRatio || 1
    const dpr = sharp
      ? Math.min(native, 2.5, Math.sqrt(sharpBudget / (width * height)))
      : Math.min(native, cap, Math.max(1, Math.sqrt(budget / (width * height))))
    // Sin cambios reales de tamaño (p. ej. la barra del navegador del celular), no se toca nada:
    // redimensionar el lienzo lo borra y se notaba como un parpadeo al hacer scroll.
    const key = `${width}x${height}@${dpr}`
    if (key === sizedKey) return
    sizedKey = key
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height, false)
    composer?.setPixelRatio(dpr)
    composer?.setSize(width, height)
    grade?.uniforms.uTexel.value.set(1 / (width * dpr), 1 / (height * dpr))
    camera.aspect = width / height
    tall = camera.aspect < 0.9
    camera.updateProjectionMatrix()
    sky.setPixelRatio(dpr)
    fluffUniforms.uPx.value = dpr
    trail?.setSize(dpr, height)
  }
  resize()
  window.addEventListener('resize', resize)

  // Compilar los shaders antes de mostrar nada: evita el tirón del primer scroll. Asíncrono
  // (KHR_parallel_shader_compile): el navegador compila en paralelo y la pantalla de carga
  // sigue animándose, en vez de congelarse mientras se compila todo de una vez.
  if (fast) adaptMaterials(scene)
  await renderer.compileAsync(scene, camera)
  bus.load = 0.8

  // --- Bucle ----------------------------------------------------------------------
  const target = () => (bus.post > 0 ? bus.post : bus.hero < 1 ? bus.hero : 1 + bus.cam)
  let us = target()
  // Milisegundos por cuadro, promediados por tiempo y no por cantidad de cuadros: a 8 fps, esperar
  // 180 cuadros eran más de 20 segundos de tirones antes de bajar cada escalón.
  let slow = 16
  let settled = -1.5 // segundos desde el último cambio (parte negativo: el arranque no cuenta)
  let smooth = 0
  // Cada vez que una subida termina en otra bajada, el techo baja: así no oscila
  // en un equipo que de verdad no da para el escalón de arriba.
  let ceiling = 3
  let lastWasUp = false
  let raf = 0
  let last = performance.now()
  let running = false
  let clock0 = last
  const pos = new THREE.Vector3()
  const tgt = new THREE.Vector3()
  const moonDir = new THREE.Vector3(-0.45, 0.8, -0.4).normalize()
  let hoverTick = 0
  let firstFrame = true
  // Ritmo de dibujo en milisegundos (0 = cada cuadro de la pantalla). Se mide en tiempo, no en cuadros:
  // en una tableta de 120 Hz, saltarse uno de cada dos seguía pidiendo 60 por segundo.
  let pace = fast ? 33 : 0
  let still = 0
  let signature = ''
  let quietSince = last
  let heldAt = 0
  let touching = false
  let redraw = false
  // Todo lo que el scroll cambia en la escena: si no varía, la imagen puede quedar fija.
  const sceneSignature = () =>
    [bus.hero, bus.cam, bus.post, bus.dawn, bus.rain, bus.shop, bus.owner, bus.ownerPhone, bus.anaPhone, bus.sold, bus.signs, bus.beams, bus.truck.t, bus.dental.t, ...Object.values(bus.fl)]
      .map((v) => Number(v).toFixed(3))
      .join()
  const onTouch = () => (touching = true)
  const onTouchEnd = (e: TouchEvent) => (touching = e.touches.length > 0)
  const onResized = () => (redraw = true)
  if (fast) {
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    window.addEventListener('resize', onResized)
  }
  /** Si la toma nítida le cuesta demasiado a este equipo, la próxima se pide más chica. */
  const measureSharp = (from: number) => {
    const gl = renderer.getContext() as WebGL2RenderingContext
    const fence = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!fence) return
    gl.flush()
    const check = () => {
      const state = gl.isContextLost() ? gl.WAIT_FAILED : gl.clientWaitSync(fence, 0, 0)
      if (state === gl.TIMEOUT_EXPIRED && performance.now() - from < 3000) return void window.setTimeout(check, 16)
      gl.deleteSync(fence)
      if (performance.now() - from > 450) sharpBudget = Math.max(1.4e6, sharpBudget * 0.7)
    }
    window.setTimeout(check, 16)
  }

  // ?perf=1 muestra un panel con los datos del equipo (para diagnosticar en una tablet real sin herramientas).
  const perfOn = new URLSearchParams(window.location.search).has('perf')
  let perfEl: HTMLDivElement | null = null
  let perfT = 0
  let perfN = 0
  if (perfOn) {
    renderer.info.autoReset = false
    Object.assign(window, { __zvDbg: { renderer, scene, camera, THREE } })
    perfEl = document.createElement('div')
    perfEl.setAttribute('aria-hidden', 'true')
    perfEl.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.78);color:#8f8;font:11px/1.35 ui-monospace,Menlo,monospace;white-space:pre;pointer-events:none'
    document.body.appendChild(perfEl)
  }

  const frame = (now: number) => {
    raf = 0
    if (!running) return
    // La escena de Altura, si está en pantalla, también dibuja: se reparte la GPU entre las dos.
    // Y en un equipo débil, con el scroll quieto, se dibuja menos (queda GPU para el resto de la página).
    const moving = Math.abs(target() - us) > 0.002
    if (fast) {
      const next = sceneSignature()
      if (next !== signature || moving || touching || bus.rain > 0.01) quietSince = now
      signature = next
      const quiet = now - quietSince > 350
      if (sharp && quiet && !redraw) {
        raf = requestAnimationFrame(frame)
        return
      }
      redraw = false
      if (quiet !== sharp) {
        sharp = quiet
        if (sharp) heldAt = now
        else {
          // El tiempo de la escena no corrió mientras estuvo fija: sigue desde donde quedó, sin salto.
          clock0 += now - heldAt
          last = now - pace
        }
        resize()
      }
    }
    const wait = fast && bus.altura ? (moving ? 50 : 120) : fast && still > 1 && !moving ? 66 : bus.altura && tier !== 'high' ? 33 : pace
    if (!sharp && now - last < wait - 5) {
      raf = requestAnimationFrame(frame)
      return
    }
    const rawDt = (now - last) / 1000
    const dt = Math.min(0.05, rawDt)
    last = now
    const t = ((sharp ? heldAt : now) - clock0) / 1000

    // Para grabar el recorrido cuadro a cuadro en desarrollo: la cámara salta al plano exacto.
    const snap = process.env.NODE_ENV !== 'production' && (window as unknown as { __zvSnap?: boolean }).__zvSnap
    // La cámara usa el tiempo real: con el tope de 50 ms, a pocos cuadros por segundo avanzaba en cámara lenta
    // y se quedaba atrás del dedo.
    const camDt = Math.min(0.4, rawDt)
    us = snap ? target() : us + (target() - us) * (1 - Math.exp(-camDt * (fast ? 6 : 4.2)))
    still = moving ? 0 : still + camDt
    pointer.sx += (pointer.nx - pointer.sx) * (1 - Math.exp(-dt * 2.4))
    pointer.sy += (pointer.ny - pointer.sy) * (1 - Math.exp(-dt * 2.4))

    const fov = sampleRig(us, tall, pos, tgt)
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
      trail?.setSize(renderer.getPixelRatio(), height)
    }
    // Respiración de cámara y parallax con el mouse (no cambia el plano, solo lo hace vivo)
    pos.x += Math.sin(t * 0.21) * 0.07 + pointer.sx * 0.32
    pos.y += Math.sin(t * 0.17) * 0.04 + pointer.sy * 0.16
    tgt.x += pointer.sx * 0.5
    tgt.y += pointer.sy * 0.25
    camera.position.copy(pos)
    camera.lookAt(tgt)
    camera.updateMatrixWorld()

    const tod = timeOfDay(us, bus.dawn)
    const L = lightAt(tod)
    renderer.toneMappingExposure = L.exposure
    const fog = scene.fog as THREE.FogExp2
    fog.color.copy(L.fog)
    fog.density = L.fogDensity + bus.rain * 0.0035
    renderer.setClearColor(L.fog)
    hemi.color.copy(L.hemiSky)
    hemi.groundColor.copy(L.hemiGround)
    // Sin mapa de entorno, la luz de relleno la pone el cielo
    hemi.intensity = L.hemi
    if (fast) {
      const day = THREE.MathUtils.clamp(L.sunHeight, 0, 1)
      hemi.intensity *= FAST_FILL + day * 1.5
      // De día el cielo ilumina también lo que mira hacia abajo o a la sombra: sin esto las fachadas se iban a negro
      hemi.groundColor.lerp(L.skyMid, 0.2 + day * 0.4)
      haze.visible = day > 0.02
      haze.position.copy(sky.sunDir).multiplyScalar(300).add(camera.position)
      haze.material.opacity = 0.34 * day
    }

    sky.update(L, t, us, camera)
    // Luz principal: el sol si está arriba; si no, la luna.
    const sunUp = L.sunHeight > 0
    key.color.copy(L.key)
    key.intensity = L.keyIntensity
    key.position.copy(tgt).addScaledVector(sunUp ? sky.sunDir : moonDir, 90)
    key.target.position.copy(tgt)
    key.castShadow = renderer.shadowMap.enabled && quality >= 3 && sunUp && L.keyIntensity > 0.8

    city.update(L, t)
    parks.update(L)
    shop.update(L, bus.shop, bus.sold, t)
    story.update(bus, t, bus.hover)
    street.update(L, bus.signs, bus.beams, t, bus.hover)
    foodTruck.update(L, t, bus.truck)
    dental.update(L, t, bus.dental, us)
    updateEnv(tod, L.lamps)
    updateReflections(L.wet)
    for (const { e, s } of sheens) {
      mirrored.set(e.pos.x, -e.pos.y, e.pos.z)
      rayDir.subVectors(mirrored, camera.position)
      const k = (0.05 - camera.position.y) / rayDir.y
      s.visible = L.wet * L.lamps > 0.02 && k > 0 && k < 1 && camera.position.y < 14
      if (!s.visible) continue
      s.position.copy(camera.position).addScaledVector(rayDir, k)
      s.scale.set(5.5, 1.5, 1)
      s.material.opacity = 0.3 * L.wet * L.lamps
    }
    for (const { e, s } of glows) {
      const level = Math.min(1, e.level())
      s.visible = level > 0.02
      s.material.opacity = level * GLOW * (0.35 + 0.65 * L.lamps)
    }

    rainUniforms.uTime.value = t
    rainUniforms.uIntensity.value = bus.rain
    rainUniforms.uOrigin.value.set(tgt.x, 0, 0)
    rain.visible = bus.rain > 0.01
    fluffUniforms.uTime.value = t
    fluffUniforms.uCenter.value.copy(tgt).lerp(camera.position, 0.6)
    fluffUniforms.uLight.value = 0.35 + Math.max(L.hemi - 0.5, 0) * 0.9 + L.lamps * 0.25
    trail?.update(dt)

    // DOM que sigue a la escena
    for (const el of anchorEls) {
      const p = anchorPoints[el.dataset.anchor!]
      if (p) setAnchor(el, p, true)
    }
    for (const f of story.flights) {
      const el = flightEls.get(f.id)
      if (el) setAnchor(el, f.curve.getPoint(Math.min(1, Math.max(0, bus.fl[f.id] ?? 0))), false)
    }

    // Qué hay bajo el mouse (cada tres cuadros alcanza)
    hoverTick += 1
    if (fine && hoverTick % 3 === 0) {
      let hit = ''
      if (pointer.inside) {
        raycaster.setFromCamera(new THREE.Vector2(pointer.nx, pointer.ny), camera)
        const hits = raycaster.intersectObjects(proxies, false)
        if (hits.length) hit = hits[0].object.name
      }
      if (bus.hover !== hit) bus.hover = hit
    }

    if (bloom) bloom.strength = 0.42 - Math.min(0.15, Math.max(0, L.sunHeight) * 0.15)
    if (grade) grade.uniforms.uTime.value = t

    // Gobernador de calidad: si el equipo no da la talla baja un escalón (sombras, brillo, resolución),
    // o dos de una vez si va muy lejos. Al final, 30 cuadros parejos en vez de tirones.
    const governed = dev.__zvQuality === undefined && pinned === undefined
    // Solo cuenta al ritmo normal: en reposo se dibuja menos a propósito y eso no es lentitud.
    if (sharp || wait !== pace) {
      slow = Math.max(pace, 16)
      settled = Math.min(settled, 0.6)
    } else if (governed && rawDt < 2.5 && !document.hidden) {
      const k = 1 - Math.exp(-rawDt * 2.5)
      slow += (rawDt * 1000 - slow) * k
      settled += rawDt
      const goal = Math.max(wait, 25)
      const change = (next: number) => {
        quality = Math.max(floor, Math.min(3, next))
        settled = 0
        smooth = 0
        slow = goal
        applyQuality()
        resize()
        try {
          localStorage.setItem(memoryKey, String(quality))
        } catch {
          // Sin almacenamiento, la próxima visita se mide de nuevo.
        }
      }
      // Recién subido se exige más: si no mantiene la fluidez, se devuelve.
      if (settled > 1.2 && slow > goal * (lastWasUp ? 1.2 : 1.4)) {
        if (quality > floor) {
          // Si recién había subido y vuelve a no dar, ese escalón queda vedado.
          if (lastWasUp) ceiling = quality - 1
          lastWasUp = false
          change(quality - (slow > goal * 2.2 ? 2 : 1))
        } else if (pace === 0) {
          pace = 33
          settled = 0
          slow = 33
        }
      } else if (quality < ceiling) {
        // Varios segundos seguidos holgados: se prueba un escalón más arriba. Con el ritmo topado no se
        // ve cuánto sobra, así que se prueba y, si no da, se devuelve en un segundo y no se insiste.
        smooth = slow < (pace ? pace * 1.12 : 20) ? smooth + rawDt : 0
        if (smooth > (pace ? 3 : 6)) {
          lastWasUp = true
          change(quality + 1)
        }
      }
    }
    if (contextLost) {
      raf = requestAnimationFrame(frame)
      return
    }
    if (perfEl) renderer.info.reset()
    if (composer) composer.render()
    else renderer.render(scene, camera)
    if (perfEl) {
      perfN += 1
      if (now - perfT > 500 || sharp) {
        const info = renderer.info
        const fps = (perfN * 1000) / Math.max(1, now - perfT)
        perfEl.textContent =
          `ZeroVisto perf · tier ${tier}${lite ? ' · lite' : ''}\n` +
          `${device.gpu || 'gpu ?'}\n` +
          `fps ${fps.toFixed(1)} · real ${(1000 / fps).toFixed(0)} ms · cuadro ${slow.toFixed(0)} ms · ritmo ${wait || 'libre'}\n` +
          `calidad ${quality}${sharp ? ' · nítida' : ''} · dpr ${renderer.getPixelRatio().toFixed(2)} · ${width}x${height}\n` +
          `llamadas ${info.render.calls} · triángulos ${(info.render.triangles / 1000).toFixed(0)}k\n` +
          `geometrías ${info.memory.geometries} · texturas ${info.memory.textures}`
        perfT = now
        perfN = 0
      }
    }
    if (sharp) measureSharp(now)
    if (firstFrame) {
      firstFrame = false
      bus.load = 1
      canvas.dataset.ready = 'true'
      document.documentElement.dataset.world = 'on'
    }
    raf = requestAnimationFrame(frame)
  }

  const start = () => {
    if (running || document.hidden) return
    running = true
    last = performance.now()
    redraw = true
    raf = requestAnimationFrame(frame)
  }
  const stop = () => {
    running = false
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }
  const onVisibility = () => (document.hidden ? stop() : start())
  document.addEventListener('visibilitychange', onVisibility)
  const onLost = (e: Event) => {
    e.preventDefault()
    stop()
  }
  canvas.addEventListener('webglcontextlost', onLost)
  start()

  return () => {
    stop()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('resize', resize)
    window.removeEventListener('touchstart', onTouch)
    window.removeEventListener('touchend', onTouchEnd)
    window.removeEventListener('touchcancel', onTouchEnd)
    window.removeEventListener('resize', onResized)
    window.removeEventListener('pointermove', onPointer)
    document.documentElement.removeEventListener('pointerleave', onLeave)
    canvas.removeEventListener('webglcontextlost', onLost)
    trail?.dispose()
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      mesh.geometry?.dispose?.()
      const mat = mesh.material as (THREE.Material & { map?: THREE.Texture | null }) | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
      else {
        mat?.map?.dispose()
        mat?.dispose?.()
      }
    })
    perfEl?.remove()
    envRT?.dispose()
    pmrem.dispose()
    composer?.dispose()
    renderer.dispose()
    delete canvas.dataset.ready
    delete document.documentElement.dataset.world
  }
}
