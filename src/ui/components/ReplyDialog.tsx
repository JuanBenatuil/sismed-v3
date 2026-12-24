import { useEffect, useState } from 'react'
import type { Consultation } from '../../domain/consultation'
import type { Reply } from '../../domain/delivery'
import { useBackup, useBackupState } from '../backup'
import { formatMoment } from '../format'
import { useModal } from '../useModal'

/** Lo que contestó el paciente (#139). Su texto viene de afuera: se muestra tal cual, nunca como HTML. */
export function ReplyDialog({
  consultation: c,
  patientName,
  onClose,
}: {
  consultation: Consultation
  patientName: string
  onClose: () => void
}) {
  const backup = useBackup()
  const { reading, online } = useBackupState()
  const [now] = useState(() => new Date())
  const [replies, setReplies] = useState<Reply[]>()
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const ref = useModal<HTMLDivElement>(onClose)

  useEffect(() => {
    if (!backup) return
    // El permiso se pide en una ventanita de Google: su código debe estar cargado antes del clic.
    if (!reading) return void backup.prepareAuth().catch(() => {})
    let alive = true
    backup.readReplies(c).then(
      (list) => alive && setReplies(list),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [backup, reading, c, attempt])

  const enable = () => {
    setError('')
    backup?.enableReading().then(
      (granted) =>
        !granted && setError('Google no dio el permiso: en su ventana hay que dejar marcada la casilla.'),
      (e: Error) => setError(e.message),
    )
  }
  const retry = () => {
    setFailed(false)
    setAttempt(attempt + 1)
  }
  const url = backup?.threadUrl(replies?.[0]?.thread || c.mailThreads?.at(-1))

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className="dialog dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="respuesta-titulo"
      >
        <h2 id="respuesta-titulo" className="dialog__title truncate" title={patientName}>
          Respuesta de {patientName}
        </h2>
        {!reading ? (
          <>
            <p className="muted">
              Para mostrarla aquí, Google pide permiso para leer los correos de la cuenta. La app solo abre
              las respuestas a tus informes, cuando aprietas “Ver respuesta”, y no guarda lo que dicen.
            </p>
            {error && (
              <p className="field__hint field__hint--error" role="alert">
                {error}
              </p>
            )}
          </>
        ) : failed ? (
          <p className="status status--warn" role="alert">
            {online ? 'No se pudo leer la respuesta en Gmail.' : 'No hay internet para leer la respuesta.'}
          </p>
        ) : !replies ? (
          <p className="muted" role="status">
            Leyendo la respuesta…
          </p>
        ) : replies.length === 0 ? (
          <p className="muted">La respuesta ya no está en Gmail. Puede que se haya borrado.</p>
        ) : (
          <ul className="replies" aria-label="Respuestas" tabIndex={0}>
            {replies.map((r, i) => (
              <li key={i}>
                <p className="muted small replies__from">
                  <span className="truncate" title={r.from}>
                    {r.from}
                  </span>
                  <span className="num">{formatMoment(r.at, now)}</span>
                </p>
                <p className="replies__text">{r.text || 'El mensaje no trae texto.'}</p>
                {r.attachments > 0 && (
                  <p className="muted small">
                    Trae {r.attachments === 1 ? 'un archivo adjunto' : `${r.attachments} archivos adjuntos`}:
                    se ven en Gmail.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="actions dialog__actions">
          {url && (
            <a
              className="btn btn--secondary"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-no-renew
            >
              Abrir en Gmail
            </a>
          )}
          {!reading ? (
            <button
              type="button"
              className="btn"
              data-autofocus
              data-no-renew
              disabled={!online}
              onClick={enable}
            >
              Permitir leerla aquí
            </button>
          ) : (
            failed && (
              <button type="button" className="btn btn--secondary" data-no-renew onClick={retry}>
                Reintentar
              </button>
            )
          )}
          <button
            type="button"
            className={reading ? 'btn' : 'btn btn--secondary'}
            data-autofocus={reading || undefined}
            onClick={onClose}
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
