import { useState } from 'react'
import {
  isDiscarded,
  reportPhotos,
  resumeStep,
  type Consultation,
  type Photo,
} from '../../domain/consultation'
import { ageOn, insuranceLabel } from '../../domain/patient'
import { formatRun } from '../../domain/run'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { StageLabel } from '../components/StageLabel'
import { formatDate } from '../format'
import { useLoad } from '../storage'
import { usePhotoUrl } from '../usePhotoUrl'

/** Miniaturas por consulta en la ficha; el resto se cuenta ("+3"). */
const MAX_THUMBS = 4

interface Props {
  id: string
  onBack: () => void
  onEdit: () => void
  /** Nueva consulta con el RUN del paciente ya escrito (#85). */
  onNewConsultation: (run: string) => void
  onOpenConsultation: (id: string) => void
}

export function PatientScreen({ id, onBack, onEdit, onNewConsultation, onOpenConsultation }: Props) {
  const [today] = useState(() => new Date())
  const patient = useLoad((s) => s.getPatient(id), id)
  const consultations = useLoad(
    (s) => s.listConsultations(id).then((all) => all.filter((c) => !isDiscarded(c))),
    id,
  )
  if (!patient) return <ScreenHeader title="" onBack={onBack} />

  const data: [string, string][] = [
    ['RUN', formatRun(patient.runBody)],
    ['Edad', patient.birthDate ? `${ageOn(patient.birthDate, today)} años` : 'Sin indicar'],
    ['Previsión', insuranceLabel(patient) ?? 'Sin indicar'],
    ['Correo', patient.email ?? 'Sin correo'],
    ['Teléfono', patient.phone ?? 'Sin indicar'],
    ['Consultas', String(consultations?.length ?? 0)],
  ]

  return (
    <>
      <ScreenHeader title={patient.name} onBack={onBack} />
      <div className="content content--wide">
        <section className="card patient-card">
          <dl className="data-grid" style={{ margin: 0 }}>
            {data.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd title={v}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="actions">
            <button type="button" className="btn btn--secondary" onClick={onEdit}>
              Editar datos
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onNewConsultation(formatRun(patient.runBody))}
            >
              <Icon name="camera" />
              Nueva consulta
            </button>
          </div>
        </section>

        <h2 className="section-title">Consultas</h2>
        {consultations && consultations.length === 0 && (
          <section className="card empty">
            <span className="muted">
              Todavía no tiene consultas. Usa “Nueva consulta” para empezar la primera.
            </span>
          </section>
        )}
        {consultations && consultations.length > 0 && (
          <section className="list">
            {consultations.map((c) => (
              <VisitRow key={c.id} consultation={c} onOpen={() => onOpenConsultation(c.id)} />
            ))}
          </section>
        )}
      </div>
    </>
  )
}

/** Una consulta en la ficha: con su motivo y sus fotos se reconoce sin abrirla. */
function VisitRow({ consultation: c, onOpen }: { consultation: Consultation; onOpen: () => void }) {
  const loaded = useLoad((s) => s.listPhotos(c.id), c.id)
  const photos = loaded ?? []
  const inReport = reportPhotos(photos)
  // Si todavía no elige ninguna, se muestran las que tomó.
  const shown = inReport.length ? inReport : photos
  const more = shown.length - MAX_THUMBS
  return (
    <button type="button" className="row visit" onClick={onOpen}>
      <span className="row__main">
        <span className="row__name truncate" title={c.kind}>
          {c.kind}
        </span>
        <span className="muted small num">{formatDate(c.date)}</span>
      </span>
      <span className="visit__reason truncate" title={c.reason}>
        {c.reason}
      </span>
      <span className="visit__photos" aria-hidden="true">
        {shown.slice(0, MAX_THUMBS).map((p) => (
          <VisitPhoto key={p.id} photo={p} />
        ))}
        {more > 0 && <span className="muted small num">+{more}</span>}
      </span>
      {c.imported ? (
        <span className="visit__status status">Importada</span>
      ) : (
        loaded && (
          <StageLabel className="visit__status" consultation={c} step={resumeStep(c, photos.length > 0)} />
        )
      )}
    </button>
  )
}

function VisitPhoto({ photo }: { photo: Photo }) {
  const url = usePhotoUrl(photo.id)
  return <span className="visit__photo">{url && <img src={url} alt="" decoding="async" />}</span>
}
