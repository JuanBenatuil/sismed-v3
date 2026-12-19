import { useOnline } from '../useOnline'
import { Icon } from './Icon'
import { OfflineBanner } from './OfflineBanner'
import { SyncChip } from './SyncChip'

export function ScreenHeader({
  crumb,
  title,
  onBack,
}: {
  crumb: string
  title: string
  onBack?: () => void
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
            <div className="header__crumb" title={crumb}>
              {crumb}
            </div>
            <h1 className="header__title" title={title}>
              {title}
            </h1>
          </div>
        </div>
        <SyncChip online={online} cloudConnected={false} />
      </header>
      {!online && <OfflineBanner />}
    </>
  )
}
