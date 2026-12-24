import { useEffect } from 'react'
import { useBackup, useBackupState, type BackupState } from '../backup'
import { missing } from '../pending'
import { useModal } from '../useModal'
import { Icon } from './Icon'

/**
 * Freno al cerrar (#127). Si falta subir algo a Drive, el navegador pregunta antes de cerrar (su texto no se
 * puede cambiar y no permite bloquear del todo); quien se queda ve cuánto falta y cuándo ya puede cerrar.
 */
export function CloseGuard() {
  const backup = useBackup()
  const state = useBackupState()
  useEffect(() => {
    if (!backup) return
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!backup.holdClose()) return
      e.preventDefault()
      // Corre solo si se eligió quedarse: mientras la pregunta está abierta, la página está detenida.
      setTimeout(() => backup.stayed(), 0)
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [backup])
  if (!backup || !state.closing) return null
  return (
    <CloseDialog
      state={state}
      onUpload={() => void backup.uploadNow().catch(() => {})}
      onClose={() => backup.closeAnswered()}
    />
  )
}

function CloseDialog({
  state,
  onUpload,
  onClose,
}: {
  state: BackupState
  onUpload: () => void
  onClose: () => void
}) {
  const ref = useModal<HTMLDivElement>(onClose)
  const done = !state.urgent
  const { left } = state.imports
  const waiting = !done && state.online && state.stuck
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="cerrar-titulo">
        <h2 id="cerrar-titulo" className={done ? 'dialog__title' : 'dialog__title dialog__title--warn'}>
          {!done && <Icon name="warning" size={26} />}
          {done ? 'Listo, ya puedes cerrar' : missing(state)}
        </h2>
        <p className="muted" role="status">
          {done
            ? left > 0
              ? 'Lo último que hiciste ya tiene su copia en Drive.'
              : 'Todo tiene su copia en Drive.'
            : !state.online
              ? 'No hay internet. Todo queda guardado en este computador y se sube cuando vuelvas a abrir la app con conexión.'
              : waiting
                ? state.phase !== 'needsClick' && state.error
                  ? `La subida no avanza. ${state.error} Se reintenta sola; también puedes apretar “Subir ahora”.`
                  : 'La subida está detenida. Aprieta “Subir ahora” y, si Google pide permiso, acéptalo.'
                : 'Se está subiendo a Drive. Espera un momento antes de cerrar: aquí te avisamos.'}
        </p>
        {left > 0 && (
          <p className="muted">
            {left === 1 ? 'Falta 1 informe importado' : `Faltan ${left} informes importados`}. No tienes que
            esperar:
            {' sigue al volver a abrir la app.'}
          </p>
        )}
        <div className="actions dialog__actions">
          <button
            type="button"
            className={waiting ? 'btn btn--secondary' : 'btn'}
            data-autofocus={waiting ? undefined : true}
            onClick={onClose}
          >
            {done ? 'Entendido' : 'Seguir en la app'}
          </button>
          {waiting && (
            <button type="button" className="btn" data-autofocus data-no-renew onClick={onUpload}>
              Subir ahora
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
