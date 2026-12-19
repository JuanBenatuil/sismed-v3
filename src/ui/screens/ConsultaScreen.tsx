import { formatRun } from '../../domain/run'
import { ScreenHeader } from '../components/ScreenHeader'
import { useLoad } from '../storage'

export function ConsultaScreen({ patientId, onBack }: { patientId?: string; onBack?: () => void }) {
  const patient = useLoad(
    (s) => (patientId ? s.getPatient(patientId) : Promise.resolve(undefined)),
    patientId ?? '',
  )
  return (
    <>
      <ScreenHeader
        crumb={patient ? `${patient.name} · RUN ${formatRun(patient.runBody)}` : 'SisMed'}
        title={patient ? 'Consulta de hoy' : 'Consulta'}
        onBack={onBack}
      />
      <div className="content">
        <section className="card empty">
          <h2 className="card__title">
            {patient ? 'La consulta se construye en el próximo bloque' : 'No hay una consulta abierta'}
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            Tendrá tres pasos: fotos, informe, y PDF y envío. Para empezar una, abre la ficha de un paciente y
            usa “Nueva consulta”.
          </p>
        </section>
      </div>
    </>
  )
}
