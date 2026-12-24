import { useEffect, useState } from 'react'
import type { ConsultationItem } from '../../application/inicio'
import { confirmReceived, sentReports, TRACK_DAYS, undoReceived } from '../../application/tracking'
import type { Consultation } from '../../domain/consultation'
import { daysSince, isReceived } from '../../domain/delivery'
import { useBackup, useBackupState } from '../backup'
import { Icon } from '../components/Icon'
import { ReplyDialog } from '../components/ReplyDialog'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatMoment, formatTime } from '../format'
import { useProfiles } from '../profiles'
import { notifyDataChanged, useLoad, useStorage } from '../storage'

function waitingFor(c: Consultation, now: Date) {
  const days = daysSince(c.sentAt!, now)
  const since = days === 0 ? '' : days === 1 ? ' · 1 día' : ` · ${days} días`
  // Los enviados con una versión anterior no guardaron su conversación.
  return c.mailThreads?.length ? `Sin respuesta${since}` : `Se confirma a mano${since}`
}

/** Informes enviados (#125): cuáles recibió el paciente, cuáles rebotaron y cuáles siguen sin respuesta. */
export function EnviadosScreen({
  onOpenConsultation,
}: {
  onOpenConsultation: (consultationId: string, patientId: string) => void
}) {
  const store = useStorage()
  const profileId = useProfiles().active?.id
  const backup = useBackup()
  const { tracking, email } = useBackupState()
  const [now] = useState(() => new Date())
  const [reply, setReply] = useState<ConsultationItem>()
  const sent = useLoad((s) => sentReports(s, profileId, now), profileId ?? '')

  useEffect(() => backup?.trackSoon(), [backup, tracking])

  const bounced = sent?.filter((i) => i.consultation.delivery?.state === 'rebotada') ?? []
  const silent = sent?.filter((i) => !i.consultation.delivery) ?? []
  // Los que rebotaron van primero: son los únicos que seguro no llegaron.
  const waiting = [...bounced, ...silent]
  const received = (sent?.filter((i) => isReceived(i.consultation)) ?? []).sort((a, b) =>
    b.consultation.delivery!.at.localeCompare(a.consultation.delivery!.at),
  )
  const mark = async (work: Promise<unknown>) => {
    await work
    notifyDataChanged()
  }

  return (
    <>
      <ScreenHeader title="Enviados" />
      <div className="content content--fill">
        <div className="split split--fill">
          <section className="card home split__main">
            <TrackingNotice />
            <div className="home__head home__head--first">
              <h2 className="card__title">Por confirmar</h2>
              <span className="muted small num">
                {waiting.length} {waiting.length === 1 ? 'informe' : 'informes'}
              </span>
            </div>
            {sent && waiting.length === 0 && (
              <p className="muted small home__empty">
                {sent.length
                  ? `Todos los informes de los últimos ${TRACK_DAYS} días están confirmados.`
                  : `No has enviado informes en los últimos ${TRACK_DAYS} días.`}
              </p>
            )}
            {waiting.length > 0 && (
              <ul className="home__list" aria-label="Informes por confirmar">
                {waiting.map(({ consultation: c, patient: p }) => {
                  const failed = c.delivery?.state === 'rebotada'
                  const open = () => onOpenConsultation(c.id, p.id)
                  return (
                    <li key={c.id} className="home__row">
                      <span className="num muted small">{formatMoment(c.sentAt!, now)}</span>
                      <span className="quick-today__who">
                        <button type="button" className="sent-name truncate" title={p.name} onClick={open}>
                          {p.name}
                        </button>
                        <span className="muted small truncate" title={c.sentTo}>
                          {c.sentTo}
                        </span>
                      </span>
                      {failed ? (
                        <span className="status status--unsent status--danger">
                          <Icon name="warning" size={16} />
                          <span>No llegó: el correo rebotó</span>
                        </span>
                      ) : (
                        <span className="muted small">{waitingFor(c, now)}</span>
                      )}
                      <span className="home__acts">
                        {failed ? (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={open}
                            aria-label={`Corregir el correo de ${p.name}`}
                          >
                            Corregir correo
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={() => void mark(confirmReceived(store, c))}
                            aria-label={`Marcar recibido el informe de ${p.name}`}
                          >
                            Marcar recibido
                          </button>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="muted small home__foot sent-foot">
              Sin respuesta no significa que no llegó: puede estar en spam, o el paciente no ha contestado.
            </p>
          </section>

          <section className="card quick-today split__side">
            <div className="card__head">
              <h2 className="card__title">Recibidos</h2>
              <span className="muted small num">
                {received.length} {received.length === 1 ? 'informe' : 'informes'}
              </span>
            </div>
            {sent && received.length === 0 && <p className="muted small">Aún no hay ninguno confirmado.</p>}
            <ul className="quick-today__list sent-list" aria-label="Informes recibidos">
              {received.map(({ consultation: c, patient: p }) => (
                <li key={c.id} className="sent-row">
                  <Icon name="check" />
                  <span className="quick-today__who">
                    <button
                      type="button"
                      className="sent-name truncate"
                      title={p.name}
                      onClick={() => onOpenConsultation(c.id, p.id)}
                    >
                      {p.name}
                    </button>
                    <span className="muted small">
                      {c.delivery!.state === 'respondida' ? 'Respondió' : 'Marcado a mano'} ·{' '}
                      {formatMoment(c.delivery!.at, now)}
                    </span>
                  </span>
                  {c.delivery!.state === 'respondida' && email && (
                    <button
                      type="button"
                      className="link small"
                      data-no-renew
                      onClick={() => setReply({ consultation: c, patient: p })}
                      aria-label={`Ver la respuesta de ${p.name}`}
                    >
                      Ver respuesta
                    </button>
                  )}
                  {c.delivery!.state === 'confirmada' && (
                    <button
                      type="button"
                      className="link small"
                      onClick={() => void mark(undoReceived(store, c))}
                      aria-label={`Quitar la marca de ${p.name}`}
                    >
                      Quitar
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="muted small home__foot">Se muestran los últimos {TRACK_DAYS} días.</p>
          </section>
        </div>
      </div>
      {reply && (
        <ReplyDialog
          consultation={reply.consultation}
          patientName={reply.patient.name}
          onClose={() => setReply(undefined)}
        />
      )}
    </>
  )
}

/** Si el seguimiento está apagado, cómo activarlo; si no, cuándo se revisó por última vez. */
function TrackingNotice() {
  const backup = useBackup()
  const state = useBackupState()
  const [error, setError] = useState('')

  // El permiso se pide en una ventanita de Google: su código debe estar cargado antes del clic.
  useEffect(() => {
    if (backup && state.email && !state.tracking) void backup.prepareAuth().catch(() => {})
  }, [backup, state.email, state.tracking])

  if (!backup || !state.email)
    return (
      <div className="notice">
        <p>
          <strong>Conecta la cuenta Google en Ajustes</strong> para que la app avise quién respondió. Mientras
          tanto puedes marcarlos a mano.
        </p>
      </div>
    )
  if (state.tracking) {
    const text = state.trackFailed
      ? 'No se pudo revisar Gmail. Se reintenta solo en unos minutos.'
      : state.trackedAt
        ? `Respuestas revisadas a las ${formatTime(state.trackedAt)}. Se revisan solas cada 5 minutos.`
        : 'Las respuestas se revisan solas mientras la app está abierta y con internet.'
    return (
      <p
        className={`${state.trackFailed ? 'status status--warn' : 'muted small'} sent-checked`}
        role="status"
      >
        {text}
      </p>
    )
  }
  const enable = () => {
    setError('')
    backup.enableTracking().then(
      (granted) =>
        !granted && setError('Google no dio el permiso: en su ventana hay que dejar marcada la casilla.'),
      (e: Error) => setError(e.message),
    )
  }
  return (
    <div className="notice">
      <p>
        <strong>La app puede avisar quién respondió y qué correo rebotó.</strong> Google pide un permiso más:
        ver remitente, asunto y fecha de los correos, no lo que dicen.
      </p>
      <div className="actions">
        <button type="button" className="btn btn--sm" data-no-renew disabled={!state.online} onClick={enable}>
          Activar seguimiento
        </button>
      </div>
      {error && (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
