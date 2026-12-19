import { useOnline } from '../useOnline'
import { Icon } from './Icon'

/**
 * Dónde están los datos, al pie del menú (docs/DISENO.md §3). Texto simple, sin píldora ni punto:
 * solo se pinta de advertencia cuando hay algo realmente en riesgo (sin internet).
 * Por ahora no hay nube conectada: el adaptador de Drive llega en el MVP (#6, #9).
 */
export function BackupStatus({
  cloudConnected,
  onConnect,
}: {
  cloudConnected: boolean
  onConnect: () => void
}) {
  const online = useOnline()
  if (!online) {
    return (
      <div className="backup backup--warn" role="status">
        <Icon name="wifiOff" size={16} />
        <span>
          Sin internet
          <span className="backup__sub">Se sube a Drive al volver</span>
        </span>
      </div>
    )
  }
  if (!cloudConnected) {
    return (
      <div className="backup" role="status">
        <Icon name="monitor" size={16} />
        <span>
          Guardado solo en este equipo
          <button type="button" className="backup__link" onClick={onConnect}>
            Conectar Google Drive
          </button>
        </span>
      </div>
    )
  }
  return (
    <div className="backup" role="status">
      <Icon name="cloud" size={16} />
      <span>Copia en Drive al día</span>
    </div>
  )
}
