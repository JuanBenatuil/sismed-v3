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
        <div className="toolbar" style={{ gap: 'var(--space-3)' }}>
          {onBack && (
            <button type="button" className="btn-icon" aria-label="Volver" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <div>
            <div className="header__crumb">{crumb}</div>
            <h1 className="header__title">{title}</h1>
          </div>
        </div>
        <SyncChip online={online} cloudConnected={false} />
      </header>
      {!online && <OfflineBanner />}
    </>
  )
}
