import { useBackup, useBackupState } from '../backup'
import { Icon } from './Icon'

/**
 * Dónde están los datos, al pie del menú (docs/DISENO.md §3). Texto simple, sin píldora ni punto:
 * solo se pinta de advertencia cuando hay algo realmente en riesgo.
 */
export function BackupStatus({ onConnect }: { onConnect: () => void }) {
  const backup = useBackup()
  const s = useBackupState()
  const count = (k: number, one: string, many: string) => (k === 1 ? `1 ${one}` : `${k} ${many}`)
  const n = s.photos
    ? count(s.photos, 'foto por subir', 'fotos por subir')
    : count(s.pending, 'cambio por subir', 'cambios por subir')

  if (!s.online) {
    return (
      <div className="backup backup--warn" role="status">
        <Icon name="wifiOff" size={16} />
        <span>
          Sin internet
          <span className="backup__sub">
            {s.email && s.pending ? `${n} al volver` : 'Todo queda en este equipo'}
          </span>
        </span>
      </div>
    )
  }
  if (!s.email) {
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
  if (s.notice) {
    return (
      <div className="backup backup--warn" role="status">
        <Icon name="cloud" size={16} />
        <span>
          Hay un aviso del respaldo
          <button type="button" className="backup__link" onClick={onConnect}>
            Ver en Ajustes
          </button>
        </span>
      </div>
    )
  }
  // Revisar si hay cambios del otro PC no es subir: solo se dice cuando hay algo por subir (#95).
  if (s.phase === 'uploading' && s.pending) {
    return (
      <div className="backup" role="status">
        <Icon name="upload" size={16} />
        <span>
          Subiendo a Drive…
          {s.photos > 0 && <span className="backup__sub">{n}</span>}
        </span>
      </div>
    )
  }
  if (s.pending) {
    return (
      <div className={s.phase === 'error' || s.stuck ? 'backup backup--warn' : 'backup'} role="status">
        <Icon name="upload" size={16} />
        <span>
          {s.phase === 'error' ? 'No se pudo subir todo' : n}
          <button
            type="button"
            className="backup__link"
            data-no-renew
            onClick={() => void backup?.uploadNow().catch(() => {})}
          >
            {s.phase === 'error' ? 'Reintentar' : 'Subir ahora'}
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
