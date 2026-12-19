import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addPhoto,
  labelPhoto,
  movePhoto,
  saveReport,
  selectAllPhotos,
  togglePhoto,
} from '../../application/consultations'
import { CONSULTATION_LIMITS, reportPhotos, type Consultation, type Photo } from '../../domain/consultation'
import { formatRun } from '../../domain/run'
import { CameraPanel } from '../components/CameraPanel'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatDate } from '../format'
import { useLoad, useStorage } from '../storage'
import { usePhotoUrl } from '../usePhotoUrl'

type Step = 1 | 2 | 3
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: 'Fotos' },
  { n: 2, label: 'Informe' },
  { n: 3, label: 'PDF y envío' },
]

export function ConsultaScreen({ consultationId, onBack }: { consultationId?: string; onBack?: () => void }) {
  const consultation = useLoad(
    (s) => (consultationId ? s.getConsultation(consultationId) : Promise.resolve(undefined)),
    consultationId ?? '',
  )
  if (!consultationId) {
    return (
      <>
        <ScreenHeader crumb="SisMed" title="Consulta" />
        <div className="content">
          <section className="card empty">
            <h2 className="card__title">No hay una consulta abierta</h2>
            <p className="muted" style={{ margin: 0 }}>
              Para empezar una, abre la ficha de un paciente y usa “Nueva consulta”.
            </p>
          </section>
        </div>
      </>
    )
  }
  if (!consultation) return <ScreenHeader crumb="Consulta" title="" onBack={onBack} />
  return <ConsultaEditor key={consultation.id} initial={consultation} onBack={onBack} />
}

function ConsultaEditor({ initial, onBack }: { initial: Consultation; onBack?: () => void }) {
  const store = useStorage()
  const patient = useLoad((s) => s.getPatient(initial.patientId), initial.patientId)
  const [step, setStep] = useState<Step>(1)
  const [version, setVersion] = useState(0)
  const photos = useLoad((s) => s.listPhotos(initial.id), `${initial.id}:${version}`) ?? []
  const refresh = () => setVersion((v) => v + 1)
  const [error, setError] = useState('')
  const report = useAutosavedReport(initial)

  const onCapture = useCallback(
    async (image: Blob) => {
      const r = await addPhoto(store, initial.id, image)
      setError(r.ok ? '' : r.error)
      setVersion((v) => v + 1)
    },
    [store, initial.id],
  )

  const inReport = reportPhotos(photos)
  const crumb = patient ? `${patient.name} · RUN ${formatRun(patient.runBody)}` : 'Consulta'

  return (
    <>
      <ScreenHeader crumb={crumb} title={`${initial.kind} · ${formatDate(initial.date)}`} onBack={onBack} />
      <div className="content">
        <div className="steps-bar">
          <ol className="steps" aria-label="Pasos de la consulta">
            {STEPS.map((s) => (
              <li key={s.n} className="step" aria-current={s.n === step ? 'step' : undefined}>
                <span className="step__num">{s.n}</span>
                {s.label}
              </li>
            ))}
          </ol>
          <span className="muted saved" role="status">
            <Icon name="check" size={14} />
            {report.saving ? 'Guardando…' : 'Guardado en este equipo'}
          </span>
        </div>

        {error && (
          <p className="field__hint field__hint--error" role="alert">
            {error}
          </p>
        )}

        {step === 1 && (
          <div className="split">
            <div className="split__main">
              <CameraPanel onCapture={onCapture} />
            </div>
            <section className="card split__side stack">
              <div className="card__head">
                <h2 className="card__title">Fotos de esta consulta</h2>
                <span className="muted small">
                  {inReport.length} de {photos.length} para el informe
                </span>
              </div>
              {photos.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>
                  Todavía no hay fotos. Captura con la cámara o agrega desde un archivo.
                </p>
              ) : (
                <>
                  <div className="actions actions--tight">
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={inReport.length === photos.length}
                      onClick={async () => {
                        await selectAllPhotos(store, photos, true)
                        refresh()
                      }}
                    >
                      Seleccionar todas
                    </button>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={inReport.length === 0}
                      onClick={async () => {
                        await selectAllPhotos(store, photos, false)
                        refresh()
                      }}
                    >
                      Quitar todas
                    </button>
                  </div>
                  <div className="thumbs">
                    {photos.map((p, i) => (
                      <PhotoToggle
                        key={p.id}
                        photo={p}
                        n={i + 1}
                        position={p.selected ? inReport.indexOf(p) + 1 : undefined}
                        onToggle={async () => {
                          await togglePhoto(store, p, photos)
                          refresh()
                        }}
                      />
                    ))}
                  </div>
                  <span className="muted small">
                    Haz clic en una foto para incluirla o quitarla del informe.
                  </span>
                </>
              )}
              <FilePicker
                onFiles={async (files) => {
                  for (const f of files) await onCapture(f)
                }}
              />
              <button type="button" className="btn" onClick={() => setStep(2)}>
                Continuar al informe
              </button>
            </section>
          </div>
        )}

        {step === 2 && (
          <div className="split">
            <section className="card split__main editor">
              <label htmlFor="informe" className="sr-only">
                Texto del informe
              </label>
              <textarea
                id="informe"
                className="editor__text"
                value={report.text}
                maxLength={CONSULTATION_LIMITS.report}
                onChange={(e) => report.change(e.target.value)}
                onBlur={report.flush}
                spellCheck
              />
              <div className="editor__foot muted small">
                {report.text.length.toLocaleString('es-CL')} /{' '}
                {CONSULTATION_LIMITS.report.toLocaleString('es-CL')} caracteres
              </div>
            </section>
            <aside className="split__side stack">
              <section className="card stack">
                <h2 className="card__title">Fotos en el informe ({inReport.length})</h2>
                {inReport.length === 0 && (
                  <p className="muted small" style={{ margin: 0 }}>
                    No hay fotos elegidas. El informe puede ir sin fotos.
                  </p>
                )}
                <ol className="report-photos">
                  {inReport.map((p, i) => (
                    <ReportPhotoRow
                      key={p.id}
                      photo={p}
                      n={i + 1}
                      first={i === 0}
                      last={i === inReport.length - 1}
                      onMove={async (dir) => {
                        await movePhoto(store, p, inReport, dir)
                        refresh()
                      }}
                      onLabel={async (label) => {
                        await labelPhoto(store, p, label)
                        refresh()
                      }}
                    />
                  ))}
                </ol>
                <button type="button" className="btn btn--secondary" onClick={() => setStep(1)}>
                  Cambiar fotos
                </button>
              </section>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  report.flush()
                  setStep(3)
                }}
              >
                Continuar a PDF y envío
              </button>
            </aside>
          </div>
        )}

        {step === 3 && (
          <section className="card empty">
            <h2 className="card__title">El PDF y el envío llegan en el próximo bloque</h2>
            <p className="muted" style={{ margin: 0 }}>
              El informe y las fotos ya quedan guardados en este equipo. Aquí se verá el PDF con el membrete y
              se enviará por correo al paciente.
            </p>
          </section>
        )}
      </div>
    </>
  )
}

/** Texto del informe con autoguardado local (medio segundo después de dejar de escribir). */
function useAutosavedReport(initial: Consultation) {
  const store = useStorage()
  const [text, setText] = useState(initial.report ?? '')
  const [saving, setSaving] = useState(false)
  const latest = useRef(initial)
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const value = pending.current
    if (value === null) return
    pending.current = null
    void saveReport(store, latest.current, value).then((c) => {
      latest.current = c
      if (pending.current === null) setSaving(false)
    })
  }, [store])

  const change = (value: string) => {
    setText(value)
    setSaving(true)
    pending.current = value
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }

  // Al salir de la pantalla, guardar lo pendiente.
  useEffect(() => flush, [flush])

  return { text, saving, change, flush }
}

function PhotoToggle({
  photo,
  n,
  position,
  onToggle,
}: {
  photo: Photo
  n: number
  position?: number
  onToggle: () => void
}) {
  const url = usePhotoUrl(photo.id)
  return (
    <button
      type="button"
      className="thumb"
      aria-pressed={photo.selected}
      aria-label={`Foto ${n}${photo.label ? `: ${photo.label}` : ''}`}
      title={photo.label}
      onClick={onToggle}
    >
      {url && <img src={url} alt="" />}
      {position && <span className="thumb__badge">{position}</span>}
    </button>
  )
}

function ReportPhotoRow({
  photo,
  n,
  first,
  last,
  onMove,
  onLabel,
}: {
  photo: Photo
  n: number
  first: boolean
  last: boolean
  onMove: (dir: -1 | 1) => void
  onLabel: (label: string) => void
}) {
  const url = usePhotoUrl(photo.id)
  const [label, setLabel] = useState(photo.label ?? '')
  return (
    <li className="report-photo">
      <span className="report-photo__img">{url && <img src={url} alt="" />}</span>
      <label className="field report-photo__label">
        <span className="sr-only">Rótulo de la foto {n}</span>
        <input
          value={label}
          maxLength={CONSULTATION_LIMITS.photoLabel}
          placeholder={`Foto ${n}`}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => label !== (photo.label ?? '') && onLabel(label)}
        />
      </label>
      <span className="report-photo__moves">
        <button
          type="button"
          className="btn-icon"
          aria-label={`Subir foto ${n}`}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <Icon name="up" />
        </button>
        <button
          type="button"
          className="btn-icon"
          aria-label={`Bajar foto ${n}`}
          disabled={last}
          onClick={() => onMove(1)}
        >
          <Icon name="down" />
        </button>
      </span>
    </li>
  )
}

function FilePicker({ onFiles }: { onFiles: (files: File[]) => void }) {
  return (
    <label className="btn btn--secondary file-picker">
      <Icon name="upload" />
      Agregar desde archivo
      <input
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    </label>
  )
}
