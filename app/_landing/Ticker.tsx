import { STREET } from './data'
import Icon from './Icon'

/**
 * Franja de rubros en movimiento: le da vida al paso del inicio a la demo y
 * deja claro de un vistazo que sirve para cualquier negocio. Se repite dos
 * veces para que el bucle no tenga salto; la segunda copia es decorativa.
 */
const EXTRA = [
  { id: 'unas', label: 'Uñas y belleza' },
  { id: 'food', label: 'Food trucks' },
]

export default function Ticker() {
  const items = [...EXTRA, ...STREET.map((s) => ({ id: s.id, label: s.label }))]
  return (
    <div className="zv-ticker" aria-label="Rubros que atiende ZeroVisto">
      <div className="zv-ticker-track">
        {[0, 1].map((copy) => (
          <ul key={copy} className="zv-ticker-list" aria-hidden={copy === 1 ? true : undefined}>
            {items.map((item, i) => (
              <li key={`${copy}-${item.id}`} className="zv-ticker-chip" data-tone={i % 5}>
                <Icon name={item.id} size={15} /> {item.label}
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}
