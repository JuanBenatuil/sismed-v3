import { useState } from 'react'
import { STATUS_LABEL } from '../../domain/consultation'
import { ageOn, initials, insuranceLabel } from '../../domain/patient'
import { formatRun } from '../../domain/run'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatDate } from '../format'
import { useLoad } from '../storage'

interface Props {
  id: string
  onBack: () => void
  onEdit: () => void
  onNewConsultation: () => void
  onOpenConsultation: (id: string) => void
}

export function PatientScreen({ id, onBack, onEdit, onNewConsultation, onOpenConsultation }: Props) {
  const [today] = useState(() => new Date())
  const patient = useLoad((s) => s.getPatient(id), id)
  const consultations = useLoad((s) => s.listConsultations(id), id)
  if (!patient) return <ScreenHeader crumb="Pacientes" title="" onBack={onBack} />

  const hasDraft = consultations?.some((c) => c.status === 'borrador')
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
      <ScreenHeader crumb="Pacientes" title={patient.name} onBack={onBack} />
      <div className="content">
        <section className="card patient-card">
          <span className="avatar avatar--lg">{initials(patient.name)}</span>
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
            <button type="button" className="btn" onClick={onNewConsultation}>
              <Icon name="camera" />
              {hasDraft ? 'Continuar consulta' : 'Nueva consulta'}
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
              <button key={c.id} type="button" className="row" onClick={() => onOpenConsultation(c.id)}>
                <span className="row__main">
                  <span className="row__name truncate">{c.kind}</span>
                  <span className="muted small">{formatDate(c.date)}</span>
                </span>
                <span className={c.status === 'borrador' ? 'chip chip--warn' : 'chip'}>
                  {STATUS_LABEL[c.status]}
                </span>
              </button>
            ))}
          </section>
        )}
      </div>
    </>
  )
}
