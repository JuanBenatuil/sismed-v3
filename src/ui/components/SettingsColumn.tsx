import { useEffect, useRef, useState, type ReactNode } from 'react'
import { reducedMotion } from '../motion'
import { Icon } from './Icon'

/** Columna de Ajustes que se desplaza sola: mientras quede algo más abajo, lo dice al pie. */
export function SettingsColumn({ children }: { children: ReactNode }) {
  const column = useRef<HTMLDivElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    if (!end.current || typeof IntersectionObserver === 'undefined') return
    const watch = new IntersectionObserver(([e]) => setMore(!e.isIntersecting), {
      root: column.current,
      // El borde de la última tarjeta no cuenta como contenido.
      rootMargin: '0px 0px 16px 0px',
    })
    watch.observe(end.current)
    return () => watch.disconnect()
  }, [])
  const goDown = () => {
    const el = column.current
    el?.scrollBy({ top: el.clientHeight * 0.8, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }
  return (
    <div className="settings__col stack" ref={column}>
      {children}
      <div className="settings__end" ref={end} aria-hidden="true" />
      {/* Fuera del orden de Tab: con el teclado, la columna ya baja sola al avanzar. */}
      <button
        type="button"
        className={more ? 'more-below' : 'more-below more-below--off'}
        tabIndex={-1}
        onClick={goDown}
      >
        Más opciones abajo
        <Icon name="down" size={16} />
      </button>
    </div>
  )
}
