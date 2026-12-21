import { Fragment } from 'react'
import type { gsap as Gsap } from 'gsap'
import { bus } from './bus'
import { CHAPTERS, DEMO_NOTE, FLIGHTS, HANDOFF_REASON, HANDOFF_SUBJECT, SUMMARY_SHOT } from './data'

/** Un título partido en palabras para revelarlas una a una; el texto entero queda para lectores de pantalla. */
export function SplitWords({ text, accent = [], breakAfter = [] }: { text: string; accent?: number[]; breakAfter?: number[] }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(' ').map((word, i) => (
          <Fragment key={`${word}-${i}`}>
            <span className="zv-wm">
              <span className={accent.includes(i) ? 'zv-w zv-acc' : 'zv-w'} style={{ '--i': i } as React.CSSProperties}>
                {word}
              </span>
            </span>
            {breakAfter.includes(i) ? <br /> : ' '}
          </Fragment>
        ))}
      </span>
    </>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Guion de la noche, en unidades de la línea de tiempo (10 por capítulo).
 * `in` = aparece la burbuja en la ventana de origen, `fly` = sale volando,
 * `land` = llega, `out` = se desvanece.
 */
const FLIGHT_CUES: Record<string, { in: number; fly: number; land: number; out: number }> = {
  f1: { in: 1.8, fly: 2.8, land: 4.3, out: 6.6 },
  f2: { in: 4.9, fly: 5.6, land: 7.1, out: 9.2 },
  f3: { in: 11.8, fly: 12.4, land: 13.7, out: 15.2 },
  f4: { in: 14.0, fly: 14.6, land: 15.9, out: 17.0 },
  f5: { in: 21.6, fly: 22.1, land: 23.3, out: 24.8 },
  f6: { in: 23.8, fly: 24.4, land: 25.7, out: 27.0 },
  f7: { in: 31.8, fly: 32.3, land: 33.6, out: 35.4 },
  f8: { in: 34.0, fly: 34.6, land: 35.9, out: 37.6 },
  f9: { in: 36.6, fly: 37.0, land: 38.3, out: 39.6 },
  f10: { in: 44.4, fly: 44.9, land: 46.2, out: 47.1 },
}
const INSERTS: { id: string; in: number; out?: number }[] = [
  { id: 'agenda', in: 16.6, out: 19.4 },
  { id: 'venta', in: 26.9, out: 29.4 },
  { id: 'amanece', in: 41.8, out: 44.2 },
  { id: 'resumen', in: 47.4 },
]
/** Cuando se apaga todo lo de la escena, antes de soltar el escenario. */
const NIGHT_CLEAR = 49.2
export const CHAPTER_UNITS = 10
/** Largo del escenario fijo, en altos de pantalla. */
export const NIGHT_SCREENS = 10

/**
 * Arma la línea de tiempo de la noche (se llama dentro de un gsap.context).
 * El scroll es el tiempo: cada tween mueve el estado compartido (`bus`) o el DOM.
 */
export function buildNight(gsap: typeof Gsap, stage: HTMLElement, lite: boolean) {
  const q = <T extends Element>(sel: string) => Array.from(stage.querySelectorAll<T>(sel))
  const one = <T extends Element>(sel: string) => stage.querySelector<T>(sel)

  const clock = one<HTMLElement>('[data-clock]')
  const proxy = { m: CHAPTERS[0].minutes, stock: 12 }
  const renderClock = () => {
    if (!clock) return
    const m = Math.round(proxy.m) % 1440
    clock.textContent = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
  }
  const stockEl = one<HTMLElement>('[data-stock]')
  const renderStock = () => {
    if (stockEl) stockEl.textContent = String(Math.round(proxy.stock))
  }

  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: stage,
      start: 'top top',
      end: () => `+=${Math.round(window.innerHeight * NIGHT_SCREENS)}`,
      pin: true,
      // 0.9 se sentía lindo con scroll suave, pero en esta sección de 10 pantallas un
      // scroll rápido (rueda fuerte, arrastrar la barra, flechas) deja a la animación muy
      // atrás del scroll real: por un instante se alcanzan a ver dos escenas montadas o un
      // tramo negro, hasta que se pone al día. Con menos retraso el salto no alcanza a notarse.
      scrub: 0.35,
      anticipatePin: 1,
      invalidateOnRefresh: true,
    },
  })
  tl.set({}, {}, CHAPTER_UNITS * CHAPTERS.length)

  // Barras de cine: se cierran al entrar a la noche, y con ellas aparece el reloj
  tl.fromTo(q('[data-bar]'), { scaleY: 0 }, { scaleY: 1, duration: 0.8, ease: 'power2.out' }, 0)
  const scenes = one('.zv-scenes')
  if (scenes) tl.fromTo(scenes, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, immediateRender: false }, 0.1)

  // Subtítulos y tarjeta de escena
  q<HTMLElement>('[data-copy]').forEach((copy, i) => {
    const o = i * CHAPTER_UNITS
    const words = Array.from(copy.querySelectorAll('.zv-w'))
    const bits = Array.from(copy.querySelectorAll('.zv-sub-b'))
    tl.fromTo(copy, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, o + 0.2)
    tl.fromTo(words, { yPercent: 110 }, { yPercent: 0, stagger: 0.06, duration: 0.7, ease: 'power3.out' }, o + 0.25)
    tl.fromTo(bits, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }, o + 0.8)
    if (i < CHAPTERS.length - 1) tl.to(copy, { autoAlpha: 0, y: -12, duration: 0.5, ease: 'power1.in' }, o + CHAPTER_UNITS - 0.6)
  })
  ;[1, 2, 3, 4].forEach((i) => {
    tl.to(proxy, { m: CHAPTERS[i].minutes, duration: 1.4, ease: 'power1.inOut', onUpdate: renderClock }, i * CHAPTER_UNITS - 0.8)
  })

  // Rótulos sobre las ventanas
  const labels = q<HTMLElement>('[data-anchor]:not([data-anchor="shelf"])')
  tl.fromTo(labels, { autoAlpha: 0 }, { autoAlpha: 1, stagger: 0.35, duration: 0.5 }, 0.5)
  const status = (id: string, from: string, to: string, at: number) => {
    const a = one(`[data-st="${id}-${from}"]`)
    const b = one(`[data-st="${id}-${to}"]`)
    if (a) tl.to(a, { autoAlpha: 0, duration: 0.3 }, at)
    if (b) tl.fromTo(b, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, at)
  }

  // --- 01 · 23:47 La cuadra. Caro apaga la luz; Ana escribe; el local cerrado responde.
  tl.to(bus, { owner: 0, duration: 0.8, ease: 'power2.in' }, 0.9)
  status('owner', 'a', 'b', 1.4)
  tl.to(bus, { anaPhone: 1, duration: 0.4 }, 1.4)
  tl.to(bus, { shop: 1, duration: 0.6, ease: 'power2.out' }, 4.3)
  status('shop', 'a', 'b', 4.4)

  // En los primeros planos del local, su rótulo sobra.
  const shopLabel = one('[data-anchor="shop"]')
  if (shopLabel) {
    tl.to(shopLabel, { autoAlpha: 0, duration: 0.4 }, 9.6)
    tl.to(shopLabel, { autoAlpha: 1, duration: 0.5 }, 30.6)
  }

  // --- 02 · 23:52 La vitrina
  tl.to(bus, { cam: 1, duration: 2.2, ease: 'power2.inOut' }, 9.4)
  // --- 03 · 00:06 El estante
  tl.to(bus, { cam: 2, duration: 2.0, ease: 'power2.inOut' }, 19.4)
  const shelf = one('[data-anchor="shelf"]')
  if (shelf) {
    tl.fromTo(shelf, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 21.2)
    tl.to(shelf, { autoAlpha: 0, duration: 0.4 }, 29.2)
  }
  tl.to(bus, { sold: 2, duration: 1.2, ease: 'power2.inOut' }, 25.7)
  tl.to(proxy, { stock: 10, duration: 1.2, ease: 'power2.inOut', onUpdate: renderStock }, 25.7)
  if (stockEl) tl.fromTo(stockEl, { color: '#f1e8d6' }, { color: '#ffb347', duration: 0.3 }, 25.7)

  // --- 04 · 02:31 Lluvia. Reclamo, el agente se pausa y le avisa a Caro.
  tl.to(bus, { cam: 3, duration: 2.2, ease: 'power2.inOut' }, 29.4)
  tl.to(bus, { rain: 1, duration: 1.6 }, 30)
  tl.to(bus, { shop: 0.18, duration: 0.6 }, 36.2)
  status('shop', 'b', 'c', 36.2)
  tl.to(bus, { ownerPhone: 1, duration: 0.3 }, 38.3)
  status('owner', 'b', 'c', 38.4)

  // --- 05 · 08:05 Amanece. Caro despierta y responde desde el panel.
  tl.to(bus, { rain: 0, duration: 1.6 }, 40)
  tl.to(bus, { dawn: 0.55, duration: 3 }, 40)
  tl.to(bus, { owner: 1, ownerPhone: 0, duration: 0.8 }, 41)
  status('owner', 'c', 'd', 41.2)
  tl.to(bus, { cam: 4, dawn: 1, duration: 3.6, ease: 'power2.inOut' }, 46.2)
  tl.to(labels, { autoAlpha: 0, duration: 0.6 }, 46.4)

  // Un solo mensaje a la vez: cuando aparece el siguiente, el anterior se va. En los primeros
  // planos del local las dos burbujas caen en el mismo lugar y montadas no se lee ninguna.
  const outAt = (i: number) => {
    const next = FLIGHTS[i + 1] && FLIGHT_CUES[FLIGHTS[i + 1].id]
    const cue = FLIGHT_CUES[FLIGHTS[i].id]
    return next ? Math.min(cue.out, next.in - 0.2) : cue.out
  }

  // Mensajes que viajan de ventana en ventana
  FLIGHTS.forEach((f, i) => {
    const cue = { ...FLIGHT_CUES[f.id], out: outAt(i) }
    const el = one<HTMLElement>(`[data-flight="${f.id}"]`)
    if (!el) return
    // El contenedor lo posiciona el mundo 3D (transform); acá solo se anima la burbuja de adentro.
    tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, cue.in)
    tl.fromTo(el.firstElementChild, { scale: 0.9, y: 10 }, { scale: 1, y: 0, duration: 0.4, ease: 'power3.out' }, cue.in)
    tl.fromTo(bus.fl, { [f.id]: 0 }, { [f.id]: 1, duration: cue.land - cue.fly, ease: 'power1.inOut' }, cue.fly)
    const ticks = el.querySelector('[data-ticks]')
    if (ticks) tl.fromTo(ticks, { color: '#8a6a3a' }, { color: '#1d6fa0', duration: 0.3 }, cue.land + 0.2)
    tl.to(el, { autoAlpha: 0, duration: 0.4 }, cue.out)
  })

  // Quién habla: mientras sale un mensaje se enciende el rótulo de la ventana de quien lo
  // escribe, para que la burbuja se lea como diálogo de ese personaje y no como texto suelto.
  // Los tramos del mismo personaje que se pisan se juntan, si no uno apagaría al otro.
  const speaking = new Map<string, [number, number][]>()
  FLIGHTS.forEach((f, i) => {
    const cue = FLIGHT_CUES[f.id]
    if (cue) speaking.set(f.from, [...(speaking.get(f.from) ?? []), [cue.in, outAt(i)]])
  })
  const QUIET = { color: '#efe7d8', borderColor: 'rgba(239, 231, 216, 0.22)', boxShadow: '0 0 0px rgba(255, 179, 71, 0)' }
  const TALKING = { color: '#ffb347', borderColor: 'rgba(255, 179, 71, 0.95)', boxShadow: '0 0 22px rgba(255, 179, 71, 0.5)' }
  speaking.forEach((spans, who) => {
    const tag = one<HTMLElement>(`[data-anchor="${who}"] .zv-anchor-n`)
    if (!tag) return
    const merged: [number, number][] = []
    for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
      const last = merged[merged.length - 1]
      if (last && a <= last[1]) last[1] = Math.max(last[1], b)
      else merged.push([a, b])
    }
    for (const [a, b] of merged) {
      tl.fromTo(tag, QUIET, { ...TALKING, duration: 0.3, immediateRender: false }, a)
      tl.fromTo(tag, TALKING, { ...QUIET, duration: 0.4, immediateRender: false }, b)
    }
  })

  // Insertos: las capturas reales del panel, como un corte de cámara. El corte se lleva
  // el rótulo de la escena (número, hora, lugar): la captura trae el suyo.
  const veil = one('[data-veil]')
  const header = one<HTMLElement>('.zv-scenes')
  INSERTS.forEach(({ id, in: at, out }) => {
    const shot = one<HTMLElement>(`[data-shot="${id}"]`)
    if (!shot) return
    const ring = shot.querySelector('[data-ring]')
    tl.fromTo(shot, { autoAlpha: 0, y: 40, scale: 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.8, ease: 'power3.out' }, at)
    if (veil) tl.to(veil, { autoAlpha: 1, duration: 0.6 }, at)
    if (header) tl.to(header, { autoAlpha: 0, duration: 0.4 }, at)
    if (ring) tl.fromTo(ring, { opacity: 0, scale: 1.06 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'power2.out' }, at + 0.8)
    if (out !== undefined) {
      tl.to(shot, { autoAlpha: 0, y: -20, ...(lite ? {} : { filter: 'blur(8px)' }), duration: 0.6, ease: 'power1.in' }, out)
      if (veil) tl.to(veil, { autoAlpha: 0, duration: 0.6 }, out)
      if (header) tl.to(header, { autoAlpha: 1, duration: 0.5 }, out + 0.3)
    }
  })
  // Al final de la noche se apaga la escena (resumen, velo, subtítulo) y se abre el telón para el día:
  // el escenario se va vacío y la calle de día queda limpia para lo que sigue.
  const copies = q<HTMLElement>('[data-copy]')
  const ending = [one('[data-shot="resumen"]'), veil, copies[copies.length - 1]].filter(Boolean)
  tl.to(ending, { autoAlpha: 0, y: -16, duration: 0.6, ease: 'power1.in' }, NIGHT_CLEAR)
  tl.to(q('[data-bar]'), { scaleY: 0, duration: 0.8, ease: 'power2.in' }, NIGHT_CLEAR)

  renderClock()
  renderStock()
  return tl
}

/** El escenario fijo de la noche (solo el marcado; la animación la arma `buildNight`). */
export default function Stage() {
  const shots = [...CHAPTERS.filter((c) => c.shot).map((c) => ({ id: c.id, ...c.shot! })), { id: 'resumen', ...SUMMARY_SHOT }]

  return (
    <section className="zv-stage" data-stage aria-label="Una noche con ZeroVisto, en cinco escenas">
      <div className="zv-veil" data-veil />

      {/* Rótulos que siguen a las ventanas del mundo 3D */}
      <div className="zv-anchors" aria-hidden="true">
        <div className="zv-anchor" data-anchor="ana">
          <i />
          <span className="zv-anchor-n">Ana</span>
          <span className="zv-anchor-s">
            <span data-st="ana-a">escribe desde su casa</span>
          </span>
        </div>
        <div className="zv-anchor zv-anchor--up" data-anchor="shop">
          <i />
          <span className="zv-anchor-n">Uñas Bella</span>
          <span className="zv-anchor-s">
            <span data-st="shop-a">cerrado</span>
            <span data-st="shop-b">cerrado · responde ZeroVisto</span>
            <span data-st="shop-c">agente en pausa · le avisó a Caro</span>
          </span>
        </div>
        <div className="zv-anchor" data-anchor="owner">
          <i />
          <span className="zv-anchor-n">Caro, la dueña</span>
          <span className="zv-anchor-s">
            <span data-st="owner-a">cerrando el día</span>
            <span data-st="owner-b">durmiendo</span>
            <span data-st="owner-c">le llegó el aviso</span>
            <span data-st="owner-d">responde desde el panel</span>
          </span>
        </div>
        <div className="zv-anchor zv-anchor--up zv-anchor--shelf" data-anchor="shelf">
          <i />
          <span className="zv-anchor-n">Esmalte semipermanente</span>
          <span className="zv-anchor-s zv-anchor-s--stock">
            stock <b data-stock>12</b>
          </span>
        </div>
      </div>

      {/* Mensajes que viajan */}
      <div className="zv-flights" aria-hidden="true">
        {FLIGHTS.map((f) => (
          <div key={f.id} className="zv-flight" data-flight={f.id} data-kind={f.kind}>
            <div className="zv-fb">
              <p className="zv-fb-from">{f.label}</p>
              {f.kind === 'mail' ? (
                <>
                  <p className="zv-fb-subj">{HANDOFF_SUBJECT}</p>
                  <p className="zv-fb-body">Motivo: {HANDOFF_REASON}</p>
                </>
              ) : (
                <p className="zv-fb-body">{f.text}</p>
              )}
              {f.kind === 'agent' && (
                <p className="zv-fb-meta">
                  <span data-ticks>✓✓</span>
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Insertos: capturas reales del panel */}
      <div className="zv-inserts">
        {shots.map((shot) => (
          <figure
            key={shot.id}
            className="zv-shot"
            data-shot={shot.id}
            data-tilt
            data-zoom={shot.mobile ? '' : undefined}
            style={
              shot.mobile
                ? ({
                    '--mz': shot.mobile.zoom,
                    '--mx': shot.mobile.x,
                    '--my': shot.mobile.y,
                    '--mar': shot.mobile.ratio,
                    '--mhw': shot.height / shot.width,
                    '--rl': shot.ring.left,
                    '--rt': shot.ring.top,
                    '--rw': shot.ring.width,
                    '--rh': shot.ring.height,
                  } as React.CSSProperties)
                : undefined
            }
          >
            <figcaption>
              <span>{shot.caption}</span>
              <span>panel real · datos de demostración</span>
            </figcaption>
            <div className="zv-shot-img zv-tilt">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} decoding="async" />
              <span
                className="zv-ring"
                data-ring
                style={{ left: `${shot.ring.left}%`, top: `${shot.ring.top}%`, width: `${shot.ring.width}%`, height: `${shot.ring.height}%` }}
              />
            </div>
          </figure>
        ))}
      </div>

      {/* La hora de la noche: ambiente, no lo primero que se lee */}
      <div className="zv-scenes">
        <p className="zv-clock" data-clock aria-hidden="true">
          {CHAPTERS[0].time}
        </p>
        <p className="zv-place" aria-hidden="true">
          Una calle de Santiago · demostración
        </p>
      </div>

      {/* Subtítulos: la historia se lee siempre aquí, abajo al centro. El rótulo
          "Escena N de 5" lo marca como el lugar de lectura desde la primera escena. */}
      <div className="zv-subs">
        {CHAPTERS.map((c, i) => (
          <article key={c.id} className="zv-sub" data-copy>
            <p className="zv-sub-k">
              <span className="zv-sub-dots" aria-hidden="true">
                {CHAPTERS.map((_, j) => (
                  <i key={j} className={j <= i ? 'on' : undefined} />
                ))}
              </span>
              <span>
                Escena {i + 1} de {CHAPTERS.length}
              </span>
              <span className="zv-sub-kk">{c.kicker}</span>
            </p>
            <h2 className="zv-sub-h">
              <SplitWords text={c.title} />
            </h2>
            <p className="zv-sub-b">{c.body}</p>
            {i === 0 && (
              <p className="zv-sub-b zv-sub-legend">
                <span>
                  <i className="zv-key zv-key--contact" aria-hidden="true" /> tu clienta
                </span>
                <span>
                  <i className="zv-key zv-key--agent" aria-hidden="true" /> tu agente ZeroVisto
                </span>
                <span className="zv-sub-scroll">baja para avanzar la noche ↓</span>
              </p>
            )}
          </article>
        ))}
      </div>

      <div className="zv-bar zv-bar--top" data-bar aria-hidden="true" />
      <div className="zv-bar zv-bar--bottom" data-bar aria-hidden="true">
        <p className="zv-demo">{DEMO_NOTE}</p>
      </div>

      {/* La conversación completa, para lectores de pantalla */}
      <ol className="sr-only">
        {FLIGHTS.map((f) => (
          <li key={f.id}>
            {f.label}: {f.kind === 'mail' ? `${HANDOFF_SUBJECT}. Motivo: ${HANDOFF_REASON}` : f.text}
          </li>
        ))}
      </ol>
    </section>
  )
}
