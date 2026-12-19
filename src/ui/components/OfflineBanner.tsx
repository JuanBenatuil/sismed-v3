import { Icon } from './Icon'

export function OfflineBanner() {
  return (
    <div className="banner" role="status">
      <Icon name="wifiOff" size={16} />
      <span>
        Sin conexión. Puedes seguir trabajando: todo queda guardado en este equipo y se sube solo cuando
        vuelva internet.
      </span>
    </div>
  )
}
