import type { ReactNode } from 'react'
import { useOnline } from '../useOnline'
import { Icon } from './Icon'
import { OfflineBanner } from './OfflineBanner'

export function ScreenHeader({
  crumb,
  title,
  sub,
  onBack,
  tools,
  actions,
}: {
  crumb?: string
  title: string
  /** Segunda línea bajo el título (consulta: RUN, examen y fecha); con ella la cabecera es la compacta. */
  sub?: string
  onBack?: () => void
  /** En la misma línea que el título (consulta: los pasos); si no caben, bajan a su propia fila. */
  tools?: ReactNode
  /** Botones a la derecha de la cabecera (p. ej. "Descartar consulta", #85). */
  actions?: ReactNode
}) {
  const online = useOnline()
  return (
    <>
      <header className={sub === undefined ? 'header' : 'header header--consult'}>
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
            {sub && (
              <div className="header__sub truncate" title={sub}>
                {sub}
              </div>
            )}
          </div>
        </div>
        {tools && <div className="header__tools">{tools}</div>}
        {actions && <div className="header__actions">{actions}</div>}
      </header>
      {!online && <OfflineBanner />}
    </>
  )
}
