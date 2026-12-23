import { useEffect, useRef } from 'react'
import type { Photo } from '../../domain/consultation'
import { usePhotoUrl } from '../usePhotoUrl'
import { Icon } from './Icon'

/** Foto en grande para revisar el detalle antes de elegirla (#116). Flechas para pasar, Escape cierra. */
export function PhotoViewer({
  photo,
  n,
  total,
  onStep,
  onToggle,
  onClose,
}: {
  photo: Photo
  n: number
  total: number
  onStep: (dir: -1 | 1) => void
  onToggle: () => void
  onClose: () => void
}) {
  const url = usePhotoUrl(photo.id)
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => closeRef.current?.focus(), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft' && n > 1) onStep(-1)
      if (e.key === 'ArrowRight' && n < total) onStep(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const name = `Foto ${n} de ${total}${photo.label ? `: ${photo.label}` : ''}`
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="viewer" role="dialog" aria-modal="true" aria-label={name}>
        <div className="viewer__bar">
          <h2 className="card__title truncate" title={name}>
            {name}
          </h2>
          <button ref={closeRef} type="button" className="btn btn--secondary btn--sm" onClick={onClose}>
            Cerrar
          </button>
        </div>
        <div className="viewer__stage">{url && <img src={url} alt={name} />}</div>
        <div className="viewer__bar">
          <button
            type="button"
            className="btn-icon"
            aria-label="Foto anterior"
            disabled={n === 1}
            onClick={() => onStep(-1)}
          >
            <Icon name="back" />
          </button>
          <button type="button" className={photo.selected ? 'btn btn--secondary' : 'btn'} onClick={onToggle}>
            {photo.selected ? 'Quitar del informe' : 'Elegir para el informe'}
          </button>
          <button
            type="button"
            className="btn-icon"
            aria-label="Foto siguiente"
            disabled={n === total}
            onClick={() => onStep(1)}
          >
            <Icon name="forward" />
          </button>
        </div>
      </div>
    </div>
  )
}
