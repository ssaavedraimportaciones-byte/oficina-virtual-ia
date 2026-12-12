'use client'

import { useEffect, useState } from 'react'
import { COMPANY_SALES_LIVE, COMPANY_SALES_WHATSAPP, COMPANY_WHATSAPP_URL } from '@/lib/legal'
import Icon from './Icon'

/**
 * WhatsApp siempre a mano. Aparece cuando la portada quedó atrás: en el primer
 * pantallazo estorbaría al titular y a la ciudad, pero más abajo es el camino
 * más corto para que alguien nos escriba. Sin JS, el CSS lo deja visible igual.
 */
export default function Fab() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => {
      setShow(window.scrollY > window.innerHeight * 0.9)
      // En la portada el índice del recorrido se montaba sobre el recuadro de la derecha.
      document.documentElement.classList.toggle('zv-is-top', window.scrollY < window.innerHeight * 0.6)
      // En la pantalla de cierre, el índice del recorrido ya no corresponde: se esconde.
      const end = document.getElementById('preguntas')
      if (end) {
        document.documentElement.classList.toggle(
          'zv-is-end',
          window.scrollY + window.innerHeight * 0.75 > end.offsetTop,
        )
      }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      document.documentElement.classList.remove('zv-is-end')
      document.documentElement.classList.remove('zv-is-top')
    }
  }, [])

  if (!COMPANY_SALES_LIVE) return null
  return (
    <a
      href={COMPANY_WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="zv-fab"
      data-show={show ? '1' : '0'}
      data-cursor="WhatsApp"
      aria-label={`Escríbenos por WhatsApp al ${COMPANY_SALES_WHATSAPP}`}
    >
      <Icon name="whatsapp" size={22} />
      <span className="zv-fab-t">Escríbenos</span>
    </a>
  )
}
