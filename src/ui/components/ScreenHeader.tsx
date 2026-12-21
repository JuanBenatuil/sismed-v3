import type { ReactNode } from 'react'
import { useOnline } from '../useOnline'
import { Icon } from './Icon'
import { OfflineBanner } from './OfflineBanner'

export function ScreenHeader({
  crumb,
  title,
  onBack,
  actions,
}: {
  crumb?: string
  title: string
  onBack?: () => void
  /** Botones a la derecha de la cabecera (p. ej. "Descartar consulta", #85). */
  actions?: ReactNode
}) {
  const online = useOnline()
  return (
    <>
      <header className="header">
        <div className="header__left">
          {onBack && (
            <button type="button" className="btn-icon" aria-label="Volver" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <div className="header__text">
            {crumb && (
              <div className="header__crumb" title={crumb}>
                {crumb}
              </div>
            )}
            <h1 className="header__title" title={title}>
              {title}
            </h1>
          </div>
        </div>
        {actions && <div className="header__actions">{actions}</div>}
      </header>
      {!online && <OfflineBanner />}
    </>
  )
}
