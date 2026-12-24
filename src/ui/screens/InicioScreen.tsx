import { useEffect, useState } from 'react'
import {
  discardedConsultations,
  finishedToday,
  unfinishedConsultations,
  type ConsultationItem,
} from '../../application/inicio'
import { stageLabel } from '../../domain/consultation'
import { DiscardDialog } from '../components/DiscardDialog'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { StageLabel } from '../components/StageLabel'
import { formatMoment, formatTime } from '../format'
import { useProfiles } from '../profiles'
import { useLoad } from '../storage'

/** Escribiendo en un campo, la tecla N no abre una consulta. */
function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/**
 * Inicio (#85): casi siempre el paciente es nuevo, así que lo principal es "Nueva consulta".
 * Abajo, las consultas sin terminar (de cualquier día) para seguirlas o descartarlas.
 */
export function InicioScreen({
  onNew,
  onOpenConsultation,
  onTrash,
}: {
  onNew: () => void
  /** Ver las consultas descartadas (#127). */
  onTrash: () => void
  onOpenConsultation: (consultationId: string, patientId: string) => void
}) {
  const profileId = useProfiles().active?.id
  const [today] = useState(() => new Date())
  const [discard, setDiscard] = useState<ConsultationItem>()
  const open = useLoad((s) => unfinishedConsultations(s, profileId), profileId ?? '')
  const trash = useLoad((s) => discardedConsultations(s, profileId), profileId ?? '')
  const done = useLoad((s) => finishedToday(s, profileId, today), profileId ?? '')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      if (document.querySelector('[aria-modal="true"]')) return
      e.preventDefault()
      onNew()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNew])

  return (
    <>
      <ScreenHeader title="Inicio" />
      {discard && (
        <DiscardDialog
          consultationId={discard.consultation.id}
          patientName={discard.patient.name}
          onCancel={() => setDiscard(undefined)}
          onDone={() => setDiscard(undefined)}
        />
      )}
      <div className="content content--fill">
        <div className="split split--fill">
          <section className="card home split__main">
            <button type="button" className="home__new" onClick={onNew} aria-keyshortcuts="N">
              <span className="home__new-title">
                <Icon name="plus" size={28} />
                Nueva consulta
              </span>
              <span className="home__new-sub">
                Escribes el RUN y los datos del paciente, y pasas a las fotos. Atajo: <kbd>N</kbd>
              </span>
            </button>

            <div className="home__head">
              <h2 className="card__title">Sin terminar</h2>
              <span className="muted small num">
                {trash && trash.length > 0 && (
                  <button type="button" className="link small home__trash" onClick={onTrash}>
                    Papelera ({trash.length})
                  </button>
                )}
                {open?.length ?? 0} {open?.length === 1 ? 'consulta' : 'consultas'}
              </span>
            </div>
            {open && open.length === 0 && (
              <p className="muted small home__empty">No hay consultas sin terminar.</p>
            )}
            {open && open.length > 0 && (
              <ul className="home__list" aria-label="Consultas sin terminar">
                {open.map((item) => {
                  const { consultation: c, patient: p, step } = item
                  return (
                    <li key={c.id} className="home__row">
                      <span className="num muted small">{formatMoment(c.createdAt, today)}</span>
                      <span className="home__name truncate" title={p.name}>
                        {p.name}
                      </span>
                      <span className="muted small truncate" title={c.kind}>
                        {stageLabel(c, step)}
                      </span>
                      <span className="home__acts">
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => onOpenConsultation(c.id, p.id)}
                          aria-label={`Seguir la consulta de ${p.name}`}
                        >
                          Seguir
                        </button>
                        <button
                          type="button"
                          className="link home__discard small"
                          onClick={() => setDiscard(item)}
                          aria-label={`Descartar la consulta de ${p.name}`}
                        >
                          Descartar
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="card quick-today split__side">
            <div className="card__head">
              <h2 className="card__title">Terminadas hoy</h2>
              <span className="muted small num">
                {done?.length ?? 0} {done?.length === 1 ? 'consulta' : 'consultas'}
              </span>
            </div>
            {done && done.length === 0 && <p className="muted small">Aún no terminas consultas hoy.</p>}
            <div className="quick-today__list">
              {done?.map(({ consultation: c, patient: p }) => (
                <button
                  key={c.id}
                  type="button"
                  className="quick-today__row"
                  onClick={() => onOpenConsultation(c.id, p.id)}
                >
                  <span className="num muted small">{formatTime(c.finishedAt ?? c.createdAt)}</span>
                  <span className="truncate" title={p.name}>
                    {p.name}
                  </span>
                  <StageLabel consultation={c} step={4} />
                </button>
              ))}
            </div>
            <p className="muted small home__foot">
              Para buscar un paciente o una consulta antigua, usa Pacientes en el menú.
            </p>
          </section>
        </div>
      </div>
    </>
  )
}
