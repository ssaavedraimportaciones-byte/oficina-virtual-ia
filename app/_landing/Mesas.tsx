import AlturaCaso from './AlturaCaso'
import { RESERVA_CASO as caso } from './data'
import { SplitWords } from './Stage'

/**
 * Reservas de mesa para restaurantes, actuado como los otros ejemplos en vivo
 * (`data-caso`): el chat avanza con el scroll y Altura Bistró en 3D lo sigue
 * (`AlturaCaso`). Debajo, cómo funciona para cualquier restaurante.
 */

const POINTS = [
  { title: 'Dibujas tu salón', text: 'Mesas, barra, terraza y ventanas, piso por piso.' },
  { title: 'Reservas sin choques', text: 'Revisa horario, capacidad y otras reservas antes de confirmar.' },
  { title: 'Lo ves todo en el panel', text: 'Qué mesas están tomadas y las reservas que llegan por teléfono.' },
]

export default function Mesas() {
  return (
    <section id="mesas" className="zv-sec zv-caso zv-mesas" data-section="mesas" data-caso aria-labelledby="zv-mesas-title">
      <div className="zv-col zv-col--wide">
        <header className="zv-head zv-head--big" data-reveal>
          <p className="zv-label" data-reveal-item>
            <span>{caso.tag}</span> — {caso.label}
          </p>
          <h2 id="zv-mesas-title" className="zv-h2 zv-h2--case">
            <SplitWords text={caso.title} accent={caso.accent} />
          </h2>
          <p className="zv-intro" data-reveal-item>
            {caso.intro}
          </p>
        </header>

        <AlturaCaso caso={caso} />

        <ul className="zv-mesas-points" data-reveal>
          {POINTS.map((p, i) => (
            <li key={p.title} data-reveal-item>
              <span className="zv-mesas-n">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
