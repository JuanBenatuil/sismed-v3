import { useBackup, useBackupState } from '../backup'
import { importProgress, missing, onlyImports } from '../pending'
import { Icon } from './Icon'

/**
 * Dónde están los datos, al pie del menú (docs/DISENO.md §3). Texto simple, sin píldora ni punto:
 * solo se pinta de advertencia cuando hay algo realmente en riesgo.
 */
export function BackupStatus({ onConnect }: { onConnect: () => void }) {
  const backup = useBackup()
  const s = useBackupState()
  const reports = onlyImports(s)
  const n = reports
    ? s.imports.left === 1
      ? '1 informe importado por subir'
      : `${s.imports.left} informes importados por subir`
    : missing(s)

  if (!s.online) {
    return (
      <div className="backup backup--warn" role="status">
        <Icon name="wifiOff" size={16} />
        <span>
          Sin internet
          <span className="backup__sub">
            {s.email && s.pending ? `${n}. Sigue al volver.` : 'Todo queda en este equipo'}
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
  const moving = s.phase === 'uploading' || (reports && s.phase === 'idle')
  if (s.pending && moving && !s.stuck) {
    return (
      <div className="backup" role="status">
        <Icon name="upload" size={16} />
        <span>
          {reports ? 'Subiendo informes' : 'Subiendo a Drive…'}
          <span className="backup__sub num">{reports ? importProgress(s) : n}</span>
          {reports && <span className="backup__sub">Puedes cerrar la app.</span>}
        </span>
      </div>
    )
  }
  if (s.pending) {
    // Con el permiso vencido basta un clic; si falló, se dice por qué (#133).
    const failed = s.phase !== 'needsClick' && (s.phase === 'error' || s.stuck)
    return (
      <div className={failed || s.stuck ? 'backup backup--warn' : 'backup'} role="status">
        <Icon name="upload" size={16} />
        <span>
          {failed ? 'La subida no avanza' : n}
          {failed && <span className="backup__sub">{s.error ?? 'Se reintenta sola.'}</span>}
          <button
            type="button"
            className="backup__link"
            data-no-renew
            onClick={() => void backup?.uploadNow().catch(() => {})}
          >
            {failed ? 'Reintentar' : 'Subir ahora'}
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
