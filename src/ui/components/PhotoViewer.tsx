import { useEffect, useState } from 'react'
import { CONSULTATION_LIMITS, type Photo } from '../../domain/consultation'
import { useModal } from '../useModal'
import { usePhotoUrl } from '../usePhotoUrl'
import { Icon } from './Icon'

/**
 * Foto en grande (#116). Flechas para pasar, Escape cierra. Con `onToggle` se elige o quita del informe;
 * con `onLabel` se le escribe el rótulo mirándola: Enter pasa a la siguiente y Mayús+Enter vuelve.
 */
export function PhotoViewer({
  photo,
  n,
  total,
  onStep,
  onToggle,
  onLabel,
  onClose,
}: {
  photo: Photo
  n: number
  total: number
  onStep: (dir: -1 | 1) => void
  onToggle?: () => void
  onLabel?: (label: string) => void
  onClose: () => void
}) {
  const url = usePhotoUrl(photo.id)
  const [draft, setDraft] = useState<{ id: string; text: string }>()
  const label = draft?.id === photo.id ? draft.text : (photo.label ?? '')
  // Se guarda al salir del campo y también antes de pasar o cerrar: con Escape no hay `blur`.
  const commit = () => {
    if (label !== (photo.label ?? '')) onLabel?.(label)
  }
  const step = (dir: -1 | 1) => {
    commit()
    onStep(dir)
  }
  const close = () => {
    commit()
    onClose()
  }
  const ref = useModal<HTMLDivElement>(close)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Dentro del rótulo las flechas mueven el cursor.
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft' && n > 1) step(-1)
      if (e.key === 'ArrowRight' && n < total) step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const name = `Foto ${n} de ${total}${photo.label ? `: ${photo.label}` : ''}`
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={ref} className="viewer" role="dialog" aria-modal="true" aria-label={name}>
        <div className="viewer__bar">
          <h2 className="card__title truncate" title={name}>
            {name}
          </h2>
          <button
            data-autofocus={onLabel ? undefined : true}
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={close}
          >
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
            onClick={() => step(-1)}
          >
            <Icon name="back" />
          </button>
          {onToggle && (
            <button
              type="button"
              className={photo.selected ? 'btn btn--secondary' : 'btn'}
              onClick={onToggle}
            >
              {photo.selected ? 'Quitar del informe' : 'Elegir para el informe'}
            </button>
          )}
          {onLabel && (
            <label className="field viewer__label">
              <span className="sr-only">Rótulo de la foto {n}</span>
              <input
                data-autofocus
                value={label}
                maxLength={CONSULTATION_LIMITS.photoLabel}
                placeholder="Rótulo de la foto"
                onChange={(e) => setDraft({ id: photo.id, text: e.target.value })}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  if (e.shiftKey) {
                    if (n > 1) step(-1)
                  } else if (n < total) step(1)
                  else close()
                }}
              />
              <span className="field__hint">
                {n < total ? 'Enter: siguiente foto · Mayús+Enter: anterior' : 'Enter: guardar y cerrar'}
              </span>
            </label>
          )}
          <button
            type="button"
            className="btn-icon"
            aria-label="Foto siguiente"
            disabled={n === total}
            onClick={() => step(1)}
          >
            <Icon name="forward" />
          </button>
        </div>
      </div>
    </div>
  )
}
