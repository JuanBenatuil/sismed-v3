import { useBackup, useBackupState } from '../backup'
import { useOnline } from '../useOnline'
import { Icon } from './Icon'

const photosText = (n: number) =>
  n === 1 ? '1 foto está solo en este computador' : `${n} fotos están solo en este computador`

/**
 * Bajo la cabecera, cuando algo pide atención: no hay internet, o hay fotos sin copia en Drive que no
 * están subiendo (#127). Mientras suben con normalidad no aparece: lo dice el pie del menú.
 */
export function CopyBanner() {
  const backup = useBackup()
  const online = useOnline()
  const { email, photos, stuck } = useBackupState()
  const alone = Boolean(email) && photos > 0
  if (!online) {
    return (
      <div className="banner" role="status">
        <Icon name="wifiOff" size={16} />
        <span>
          {alone
            ? `Sin conexión. ${photosText(photos)}. Puedes seguir trabajando: se sube todo cuando vuelva internet.`
            : 'Sin conexión. Puedes seguir trabajando: todo queda guardado en este equipo y se sube solo cuando vuelva internet.'}
        </span>
      </div>
    )
  }
  if (!alone || !stuck) return null
  return (
    <div className="banner banner--action" role="alert">
      <Icon name="warning" size={20} />
      <span>
        <strong>{photosText(photos)}.</strong> Todavía no tienen copia en Drive.
      </span>
      <button
        type="button"
        className="btn btn--sm"
        data-no-renew
        onClick={() => void backup?.uploadNow().catch(() => {})}
      >
        Subir ahora
      </button>
    </div>
  )
}
