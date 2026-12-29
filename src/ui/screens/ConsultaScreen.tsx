import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import {
  addPhoto,
  applyTemplate,
  finishConsultation,
  labelPhoto,
  movePhoto,
  restoreConsultation,
  saveLastStep,
  saveReason,
  saveReport,
  selectAllPhotos,
  togglePhoto,
} from '../../application/consultations'
import {
  CONSULTATION_LIMITS,
  formatSize,
  isDiscarded,
  isFinished,
  isUnsent,
  reportPhotos,
  type Consultation,
  type Photo,
  resumeStep,
  type ConsultationStep,
} from '../../domain/consultation'
import { activeDesign, fichaLabels } from '../../domain/pdfDesign'
import { DEFAULT_TEMPLATES, type ReportTemplate } from '../../domain/reportTemplate'
import type { Patient } from '../../domain/patient'
import { formatRun } from '../../domain/run'
import { useBackup } from '../backup'
import { useProfiles } from '../profiles'
import { isPending, useUploads } from '../uploads'
import { CameraPanel } from '../components/CameraPanel'
import { DiscardDialog } from '../components/DiscardDialog'
import { Icon } from '../components/Icon'
import { PdfStep } from '../components/PdfStep'
import { PdfView } from '../components/PdfView'
import { PhotoViewer } from '../components/PhotoViewer'
import { ReportEditor } from '../components/ReportEditor'
import { ScreenHeader } from '../components/ScreenHeader'
import { StageLabel } from '../components/StageLabel'
import { formatDate } from '../format'
import { animateList, reducedMotion } from '../motion'
import { notifyDataChanged, useLoad, useStorage } from '../storage'
import { usePhotoColumns } from '../usePhotoColumns'
import { usePhotoUrl } from '../usePhotoUrl'

type Step = ConsultationStep
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: 'Fotos' },
  { n: 2, label: 'Elegir fotos' },
  { n: 3, label: 'Informe' },
  { n: 4, label: 'Envío' },
]

// Movimiento de las listas de fotos al capturar y al ordenar (docs/DISENO.md §10).
const capturedPhotos = animateList(180)
const sortedPhotos = animateList(200)

export function ConsultaScreen({
  consultationId,
  onBack,
  onDiscarded,
  onNew,
}: {
  consultationId?: string
  onBack?: () => void
  /** Se descartó la consulta (#85): volver a Inicio. */
  onDiscarded?: () => void
  /** Empezar otra desde una consulta terminada (#116). */
  onNew?: () => void
}) {
  const consultation = useLoad(
    (s) =>
      consultationId ? s.getConsultation(consultationId).then((c) => c ?? null) : Promise.resolve(null),
    consultationId ?? '',
  )
  const hasPhotos = useLoad(
    (s) => (consultationId ? s.listPhotos(consultationId).then((p) => p.length > 0) : Promise.resolve(false)),
    consultationId ?? '',
  )
  if (!consultationId) {
    return (
      <>
        <ScreenHeader title="Consulta" />
        <div className="content">
          <section className="card empty">
            <h2 className="card__title">No hay una consulta abierta</h2>
            <p className="muted" style={{ margin: 0 }}>
              Para empezar una, usa “Nueva consulta” en Inicio.
            </p>
          </section>
        </div>
      </>
    )
  }
  // Se descartó en otro PC mientras estaba abierta aquí (#95).
  if (consultation === null)
    return (
      <>
        <ScreenHeader title="Consulta" onBack={onBack} />
        <div className="content">
          <section className="card empty">
            <h2 className="card__title">Esta consulta ya no existe</h2>
            <p className="muted" style={{ margin: 0 }}>
              Se borró en otro computador. Los datos del paciente siguen en su ficha.
            </p>
          </section>
        </div>
      </>
    )
  if (!consultation || hasPhotos === undefined) return <ScreenHeader title="" onBack={onBack} />
  if (isDiscarded(consultation)) return <DiscardedConsultation consultation={consultation} onBack={onBack} />
  if (consultation.imported) return <ImportedReport consultation={consultation} onBack={onBack} />
  return (
    <ConsultaEditor
      key={consultation.id}
      initial={consultation}
      initialStep={resumeStep(consultation, hasPhotos)}
      onBack={onBack}
      onDiscarded={onDiscarded}
      onNew={onNew}
    />
  )
}

/** La descartaron en otro PC mientras estaba abierta aquí (#127): está en la papelera, con sus fotos. */
function DiscardedConsultation({
  consultation: c,
  onBack,
}: {
  consultation: Consultation
  onBack?: () => void
}) {
  const store = useStorage()
  return (
    <>
      <ScreenHeader title="Consulta" onBack={onBack} />
      <div className="content">
        <section className="card empty">
          <h2 className="card__title">Esta consulta está en la papelera</h2>
          <p className="muted" style={{ margin: 0 }}>
            Se descartó en otro computador. Sus fotos y lo escrito siguen guardados.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => void restoreConsultation(store, c.id).then(notifyDataChanged)}
          >
            Recuperar consulta
          </button>
        </section>
      </div>
    </>
  )
}

/** Informe antiguo importado (#62): se muestra su PDF original, sin editar. */
function ImportedReport({ consultation: c, onBack }: { consultation: Consultation; onBack?: () => void }) {
  const patient = useLoad((s) => s.getPatient(c.patientId).then((p) => p ?? null), c.patientId)
  const pdf = useLoad((s) => s.getReportFile(c.id).then((b) => b ?? null), c.id)
  const url = useMemo(() => (pdf ? URL.createObjectURL(pdf) : undefined), [pdf])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  const name = c.imported?.fileName ?? ''
  return (
    <>
      <ScreenHeader {...consultationHeading(patient, c.kind, c.date)} onBack={onBack} />
      <div className="content content--fill">
        <div className="steps-bar">
          <span className="muted small truncate" title={name}>
            Informe importado: {name}
          </span>
          {url && (
            <a className="btn btn--secondary btn--sm" href={url} target="_blank" rel="noopener">
              Abrir en otra pestaña
            </a>
          )}
        </div>
        {url ? (
          <section className="card pdf-preview split--fill">
            <PdfView url={url} title={`Informe ${name}`} />
          </section>
        ) : (
          <section className="card empty">
            <p className="muted" style={{ margin: 0 }}>
              {pdf === null &&
                'El PDF de este informe todavía no llega a este equipo. Se trae solo desde la nube.'}
            </p>
          </section>
        )}
      </div>
    </>
  )
}

function ConsultaEditor({
  initial,
  initialStep,
  onBack,
  onDiscarded,
  onNew,
}: {
  initial: Consultation
  initialStep: Step
  onBack?: () => void
  onDiscarded?: () => void
  onNew?: () => void
}) {
  const store = useStorage()
  // Se vuelve a leer cuando llega algo de otro PC (#75).
  const current = useLoad((s) => s.getConsultation(initial.id), initial.id) ?? initial
  const patient = useLoad((s) => s.getPatient(initial.patientId).then((p) => p ?? null), initial.patientId)
  const [step, setStep] = useState<Step>(initialStep)
  /** La cámara se usa una vez: tras el primer Siguiente deja de ser un paso y pasa a ser una pregunta. */
  const [cameraDone, setCameraDone] = useState(initialStep !== 1)
  const steps = cameraDone && step !== 1 ? STEPS.filter((s) => s.n !== 1) : STEPS
  const [version, setVersion] = useState(0)
  const photos = useLoad((s) => s.listPhotos(initial.id), `${initial.id}:${version}`) ?? []
  const refresh = () => setVersion((v) => v + 1)
  const [error, setError] = useState('')
  /** Última foto agregada: la lista la muestra y la destaca como confirmación (#76). */
  const [lastId, setLastId] = useState<string>()
  const report = useAutosavedReport(initial)
  const [kind, setKind] = useState(initial.kind)
  const [reason, setReason] = useState(initial.reason ?? '')
  /** El motivo es obligatorio antes del envío (#81): se avisa al intentar seguir sin él. */
  const [reasonMissing, setReasonMissing] = useState(false)
  const [keptText, setKeptText] = useState<ReportTemplate>()
  /** Foto abierta en grande desde "Elegir fotos". */
  const [zoomId, setZoomId] = useState<string>()
  // La foto que se está mirando en grande para ponerle rótulo, desde «Orden en el informe».
  const [captionId, setCaptionId] = useState<string>()
  /** El envío ya no está pendiente: "Terminar consulta" pasa a ser el botón principal. */
  const [readyToFinish, setReadyToFinish] = useState<boolean>()
  const profile = useProfiles().active
  const templates = profile?.templates ?? DEFAULT_TEMPLATES
  const reasonLabel = fichaLabels(activeDesign(profile?.designs, profile?.designId)).reason

  // Lo que se escribió en otro PC aparece aquí, salvo que aquí haya cambios sin guardar.
  const adopt = report.adopt
  useEffect(() => {
    if (!adopt(current)) return
    setKind(current.kind)
    if (document.activeElement?.id !== 'motivo') setReason(current.reason ?? '')
  }, [current, adopt])

  const chooseTemplate = async (t: ReportTemplate) => {
    void report.flush()
    // Si el texto sigue igual a una plantilla (o vacío), se cambia; si el médico ya escribió, se respeta.
    const untouched = !report.text.trim() || templates.some((x) => x.text === report.text)
    const next = await applyTemplate(store, initial, t, untouched)
    setKind(next.kind)
    if (untouched) report.load(next)
    setKeptText(untouched ? undefined : t)
  }

  const onCapture = useCallback(
    async (image: Blob) => {
      try {
        const r = await addPhoto(store, initial.id, image)
        setError(r.ok ? '' : r.error)
        if (r.ok) setLastId(r.photo.id)
        setVersion((v) => v + 1)
        return r.ok
      } catch (e) {
        setError(`La foto no se guardó. ${saveProblem(e)}`)
        return false
      }
    },
    [store, initial.id],
  )

  const keepReason = async () => {
    try {
      await saveReason(store, initial, reason)
    } catch (e) {
      setError(`El motivo no se guardó. ${saveProblem(e)}`)
    }
  }

  const inReport = reportPhotos(photos)
  const pickGrid = usePhotoColumns(photos.length)
  const zoomAt = photos.findIndex((p) => p.id === zoomId)
  const captionAt = inReport.findIndex((p) => p.id === captionId)
  const toggle = async (p: Photo) => {
    await togglePhoto(store, p, photos)
    refresh()
  }
  const goTo = (n: Step) => {
    void report.flush()
    if (n === 4 && !reason.trim()) {
      setReasonMissing(true)
      setStep(3)
      void saveLastStep(store, initial.id, 3)
      setTimeout(() => document.getElementById('motivo')?.focus(), 0)
      return
    }
    // La cámara es de una sola vez: volver a ella no cambia dónde se retoma.
    if (n !== 1) {
      setCameraDone(true)
      void saveLastStep(store, initial.id, n)
    }
    setStep(n)
  }
  // Terminar pide confirmar: si el informe no se envió, primero un aviso y luego la confirmación final.
  const backup = useBackup()
  const uploading = useUploads(backup?.uploads, initial.id).some(isPending)
  const [finishing, setFinishing] = useState<'unsent' | 'final' | undefined>()
  /** El correo está en la bandeja de salida: sale solo aunque la consulta se termine. */
  const [mailQueued, setMailQueued] = useState(false)
  const askFinish = async () => {
    const queued = Boolean(await backup?.pendingMail(initial.id))
    const sent = (await store.getConsultation(initial.id))?.sentAt
    setMailQueued(queued)
    setFinishing(sent || queued ? 'final' : 'unsent')
  }
  const [discarding, setDiscarding] = useState(false)
  const finish = async () => {
    setFinishing(undefined)
    try {
      // Terminada ya no se edita: lo escrito tiene que haber quedado guardado antes.
      if (!(await report.flush())) return
      await saveReason(store, initial, reason)
      const fresh = (await store.getConsultation(initial.id)) ?? current
      await finishConsultation(store, fresh)
    } catch (e) {
      return setError(`La consulta no se terminó. ${saveProblem(e)}`)
    }
    notifyDataChanged()
  }

  if (isFinished(current)) {
    return (
      <FinishedConsultation
        consultation={current}
        patient={patient}
        photos={inReport}
        onBack={onBack}
        onNew={onNew}
      />
    )
  }

  return (
    <>
      <ScreenHeader
        {...consultationHeading(patient, kind, initial.date)}
        onBack={onBack}
        tools={
          <>
            <ol className="steps" aria-label="Pasos de la consulta">
              {steps.map((s) => (
                <li key={s.n} className="step">
                  <button
                    type="button"
                    className="step__btn"
                    aria-current={s.n === step ? 'step' : undefined}
                    onClick={() => goTo(s.n)}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ol>
            {/* Con ancho fijo: al pasar a "Guardando…" los pasos no se mueven. */}
            <span className="muted saved" role="status">
              {!report.problem && (
                <>
                  <Icon name="check" size={14} />
                  {report.saving ? 'Guardando…' : 'Guardado en este equipo'}
                </>
              )}
            </span>
          </>
        }
        actions={
          onDiscarded && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setDiscarding(true)}>
              Descartar consulta
            </button>
          )
        }
      />
      {discarding && onDiscarded && (
        <DiscardDialog
          consultationId={initial.id}
          patientName={patient?.name ?? 'este paciente'}
          onCancel={() => setDiscarding(false)}
          onDone={onDiscarded}
        />
      )}
      <div className="content content--fill">
        {report.problem && (
          <p className="field__hint field__hint--error" role="alert">
            El informe no se está guardando. {report.problem}
          </p>
        )}
        {error && (
          <p className="field__hint field__hint--error" role="alert">
            {error}
          </p>
        )}

        {step === 1 && (
          <div className="split split--fill">
            <div className="split__main">
              <CameraPanel onCapture={onCapture} />
            </div>
            <section className="card split__side stack photos-panel">
              <div className="card__head">
                <h2 className="card__title">Fotos de esta consulta</h2>
                <span className="muted small">
                  {photos.length === 1 ? '1 tomada' : `${photos.length} tomadas`}
                </span>
              </div>
              {photos.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>
                  Todavía no hay fotos. Captura con la cámara o agrega desde un archivo.
                </p>
              ) : (
                <div className="thumbs" ref={capturedPhotos}>
                  {/* La más reciente primero (#67); el número sigue siendo el orden de captura. */}
                  {photos
                    .map((p, i) => ({ p, n: i + 1 }))
                    .reverse()
                    .map(({ p, n }) => (
                      <PhotoThumb key={p.id} photo={p} n={n} fresh={p.id === lastId} />
                    ))}
                </div>
              )}
              <FilePicker
                onFiles={async (files) => {
                  for (const f of files) await onCapture(f)
                }}
              />
              {photos.length === 0 && (
                <button type="button" className="link photos-panel__skip" onClick={() => goTo(3)}>
                  Seguir sin fotos
                </button>
              )}
            </section>
          </div>
        )}

        {step === 2 && (
          <div className="split split--fill">
            <section className="card split__main stack pick-panel">
              <div className="card__head">
                <h2 className="card__title">Elige las fotos del informe</h2>
                <span className="muted small">
                  {inReport.length} de {photos.length} elegidas · haz clic en el orden en que quieres que
                  salgan
                </span>
              </div>
              {photos.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>
                  No hay fotos en esta consulta. Vuelve a la cámara o sigue al informe sin fotos.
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
                  <div className="thumbs pick-grid" ref={pickGrid}>
                    {photos.map((p, i) => (
                      <PhotoToggle
                        key={p.id}
                        photo={p}
                        n={i + 1}
                        position={p.selected ? inReport.indexOf(p) + 1 : undefined}
                        onToggle={() => void toggle(p)}
                        onZoom={() => setZoomId(p.id)}
                      />
                    ))}
                  </div>
                </>
              )}
            </section>
            <aside className="split__side stack report-side">
              <section className="card stack report-side__photos">
                <h2 className="card__title">Orden en el informe</h2>
                {inReport.length === 0 && (
                  <p className="muted small" style={{ margin: 0 }}>
                    No hay fotos elegidas. El informe puede ir sin fotos.
                  </p>
                )}
                <ol className="report-photos" ref={sortedPhotos}>
                  {inReport.map((p, i) => (
                    <ReportPhotoRow
                      key={p.id}
                      photo={p}
                      n={i + 1}
                      first={i === 0}
                      last={i === inReport.length - 1}
                      onZoom={() => setCaptionId(p.id)}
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
              </section>
            </aside>
          </div>
        )}

        {step === 2 && zoomAt >= 0 && (
          <PhotoViewer
            photo={photos[zoomAt]}
            n={zoomAt + 1}
            total={photos.length}
            onStep={(dir) => setZoomId(photos[zoomAt + dir]?.id)}
            onToggle={() => void toggle(photos[zoomAt])}
            onClose={() => {
              setZoomId(undefined)
              // El foco vuelve a la foto que se estaba mirando.
              setTimeout(() => document.getElementById(`ampliar-${zoomId}`)?.focus(), 0)
            }}
          />
        )}

        {step === 2 && captionAt >= 0 && (
          <PhotoViewer
            photo={inReport[captionAt]}
            n={captionAt + 1}
            total={inReport.length}
            onStep={(dir) => setCaptionId(inReport[captionAt + dir]?.id)}
            onLabel={async (label) => {
              await labelPhoto(store, inReport[captionAt], label)
              refresh()
            }}
            onClose={() => {
              setCaptionId(undefined)
              setTimeout(() => document.getElementById(`rotular-${captionId}`)?.focus(), 0)
            }}
          />
        )}

        {step === 3 && (
          <div className="split split--fill">
            <section className="card split__main editor">
              <div className="editor__bar">
                <label htmlFor="examen">Examen</label>
                <select
                  id="examen"
                  value={templates.find((t) => t.name === kind)?.id ?? ''}
                  onChange={(e) => {
                    const t = templates.find((x) => x.id === e.target.value)
                    if (t) void chooseTemplate(t)
                  }}
                >
                  {!templates.some((t) => t.name === kind) && <option value="">{kind}</option>}
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <label htmlFor="motivo" className="truncate" title={reasonLabel}>
                  {reasonLabel}
                </label>
                <input
                  id="motivo"
                  className="editor__reason"
                  value={reason}
                  maxLength={CONSULTATION_LIMITS.reason}
                  placeholder="Ej. Disfonía de 1 año"
                  title={reason || undefined}
                  aria-required="true"
                  aria-invalid={reasonMissing && !reason.trim() ? true : undefined}
                  aria-describedby={reasonMissing && !reason.trim() ? 'motivo-falta' : undefined}
                  onChange={(e) => setReason(e.target.value)}
                  onBlur={() => void keepReason()}
                />
                {reasonMissing && !reason.trim() && (
                  <span id="motivo-falta" className="field__hint field__hint--error editor__note">
                    Escribe el {reasonLabel.toLowerCase()} para continuar.
                  </span>
                )}
                {keptText && (
                  <span className="muted small editor__note">
                    Se mantuvo el texto ya escrito.{' '}
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        report.change(keptText.text)
                        setKeptText(undefined)
                      }}
                    >
                      Usar el texto de la plantilla
                    </button>
                  </span>
                )}
              </div>
              <ReportEditor
                id="informe"
                label="Texto del informe"
                value={report.text}
                maxChars={CONSULTATION_LIMITS.reportChars}
                onChange={report.change}
                onBlur={() => void report.flush()}
              />
            </section>
            <aside className="split__side stack report-side">
              <section className="card stack report-side__photos">
                <h2 className="card__title">Fotos en el informe ({inReport.length})</h2>
                {inReport.length === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>
                    No hay fotos elegidas. El informe puede ir sin fotos.
                  </p>
                ) : (
                  <div className="thumbs report-side__thumbs">
                    {inReport.map((p, i) => (
                      <PhotoThumb key={p.id} photo={p} n={i + 1} position={i + 1} />
                    ))}
                  </div>
                )}
                <button type="button" className="btn btn--secondary" onClick={() => goTo(2)}>
                  Cambiar fotos
                </button>
              </section>
            </aside>
          </div>
        )}

        {step === 4 && patient && (
          <PdfStep
            patient={patient}
            consultation={{ ...current, kind, reason: reason.trim() || undefined, report: report.text }}
            photos={inReport}
            onReadyToFinish={setReadyToFinish}
          />
        )}

        {step === 4 ? (
          <>
            <FinishNav
              primary={readyToFinish ?? Boolean(current.sentAt)}
              onBack={() => goTo(3)}
              onAsk={() => void askFinish()}
            />
            {finishing === 'unsent' && (
              <ConfirmDialog
                title="El informe todavía no se ha enviado"
                warning
                cancelLabel="Todavía no"
                confirmLabel="Terminar de todos modos"
                onCancel={() => setFinishing(undefined)}
                onConfirm={() => setFinishing('final')}
              >
                <p className="muted">
                  El paciente aún no lo recibe. Si terminas ahora, podrás enviarlo después desde la consulta
                  terminada.
                </p>
              </ConfirmDialog>
            )}
            {finishing === 'final' && (
              <ConfirmDialog
                title="¿Terminar la consulta?"
                warning={photos.length > 0 && inReport.length === 0}
                cancelLabel="Cancelar"
                confirmLabel="Sí, terminar"
                onCancel={() => setFinishing(undefined)}
                onConfirm={() => void finish()}
              >
                <p>
                  La consulta quedará <strong>solo para leer</strong> y no se podrá editar.
                </p>
                {mailQueued && (
                  <p className="muted">El correo está en la bandeja de salida y se envía solo.</p>
                )}
                {uploading && (
                  <p className="muted">
                    Todavía se está subiendo un adjunto. Va a quedar en la consulta, pero no en un correo ya
                    enviado.
                  </p>
                )}
                {photos.length - inReport.length > 0 && (
                  <p className="muted">
                    {inReport.length === 0 && <strong>No elegiste ninguna foto. </strong>}
                    {photos.length - inReport.length === 1
                      ? 'Se borra la foto no elegida'
                      : `Se borran las ${photos.length - inReport.length} fotos no elegidas`}
                    .
                  </p>
                )}
              </ConfirmDialog>
            )}
          </>
        ) : (
          <StepNav step={step} steps={steps} onGo={goTo} />
        )}
      </div>
    </>
  )
}

const STEP_HINT: Record<Step, string> = {
  1: 'toma las fotos con la cámara o agrégalas desde un archivo',
  2: 'elige las fotos que van al informe y ordénalas',
  3: 'escribe el motivo y el informe',
  4: 'revisa el PDF y envíalo al paciente',
}

/** Barra fija abajo: Atrás / dónde vas / Siguiente, siempre en el mismo lugar (#66). */
function StepNav({
  step,
  steps,
  onGo,
}: {
  step: Step
  steps: { n: Step; label: string }[]
  onGo: (n: Step) => void
}) {
  const i = steps.findIndex((s) => s.n === step)
  const prev = steps[i - 1]
  const next = steps[i + 1]
  const askCamera = step === 2 && !steps.some((s) => s.n === 1)
  return (
    <nav className="step-nav" aria-label="Avanzar en la consulta">
      <button
        type="button"
        className="btn btn--secondary"
        disabled={!prev}
        onClick={() => prev && onGo(prev.n)}
      >
        ‹ {prev ? `Atrás: ${prev.label}` : 'Atrás'}
      </button>
      <span className="muted step-nav__hint">
        {/* El número no cambia aunque Fotos ya no se muestre entre los pasos. */}
        <span className="truncate">
          Paso {step} de {STEPS.length}: {STEP_HINT[step]}
        </span>
        {/* Fuera del texto que se corta: con letra grande el enlace no puede desaparecer. */}
        {askCamera && (
          <button type="button" className="link" onClick={() => onGo(1)}>
            ¿Tomar más fotos?
          </button>
        )}
      </span>
      {next ? (
        <button type="button" className="btn step-nav__next" onClick={() => onGo(next.n)}>
          Siguiente: {next.label} ›
        </button>
      ) : (
        <span className="step-nav__next" />
      )}
    </nav>
  )
}

/** Último paso: "Terminar consulta"; la confirmación es una ventana emergente (#82). */
function FinishNav({
  primary,
  onBack,
  onAsk,
}: {
  /** Mientras el informe no se envía, "Enviar por correo" es el único botón de color. */
  primary: boolean
  onBack: () => void
  onAsk: () => void
}) {
  return (
    <nav className="step-nav" aria-label="Avanzar en la consulta">
      <button type="button" className="btn btn--secondary" onClick={onBack}>
        ‹ Atrás: Informe
      </button>
      <span className="muted step-nav__hint">
        <span className="truncate">
          Paso 4 de {STEPS.length}: {STEP_HINT[4]}. Al final, termina la consulta.
        </span>
      </span>
      <button
        type="button"
        className={primary ? 'btn step-nav__next' : 'btn btn--secondary step-nav__next'}
        onClick={onAsk}
      >
        Terminar consulta
      </button>
    </nav>
  )
}

/** Consulta terminada (#82): solo lectura. PDF, fotos del informe y descarga. */
function FinishedConsultation({
  consultation: c,
  patient,
  photos,
  onBack,
  onNew,
}: {
  consultation: Consultation
  patient?: Patient | null
  photos: Photo[]
  onBack?: () => void
  onNew?: () => void
}) {
  return (
    <>
      <ScreenHeader
        {...consultationHeading(patient, c.kind, c.date)}
        onBack={onBack}
        actions={
          <>
            {/* A quién y cuándo se envió va una sola vez, sobre los botones de envío. */}
            {isUnsent(c) ? (
              <StageLabel consultation={c} step={4} note=" · solo lectura" />
            ) : (
              <span className="muted small">Terminada · solo lectura</span>
            )}
            {onNew && (
              <button type="button" className="btn" onClick={onNew}>
                <Icon name="plus" />
                Nueva consulta
              </button>
            )}
          </>
        }
      />
      <div className="content content--fill">
        {patient && (
          <PdfStep
            patient={patient}
            consultation={c}
            photos={photos}
            readOnly={
              <>
                <h2 className="card__title">Fotos del informe ({photos.length})</h2>
                {photos.length === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>
                    El informe va sin fotos.
                  </p>
                ) : (
                  <div className="thumbs report-side__thumbs">
                    {photos.map((p, i) => (
                      <PhotoThumb key={p.id} photo={p} n={i + 1} position={i + 1} />
                    ))}
                  </div>
                )}
                {(c.attachments?.length ?? 0) > 0 && (
                  <>
                    <h2 className="card__title">Adjuntos</h2>
                    <ul className="attachments__list">
                      {c.attachments!.map((a) => (
                        <li key={a.fileId} className="attachments__item">
                          <a
                            className="truncate"
                            href={a.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={a.name}
                          >
                            {a.name}
                          </a>
                          <span className="muted small">{formatSize(a.size)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            }
          />
        )}
      </div>
    </>
  )
}

/** Cabecera de una consulta: de quién es va primero, que es lo que no se puede confundir. */
function consultationHeading(patient: Patient | null | undefined, kind: string, date: string) {
  const run = patient && `RUN ${formatRun(patient.runBody)}`
  return {
    // Mientras se lee la ficha no se muestra otro título; "Consulta" es si el paciente aún no llega a este PC.
    title: patient === undefined ? '' : (patient?.name ?? 'Consulta'),
    sub: [run, kind, formatDate(date)].filter(Boolean).join(' · '),
  }
}

/** Por qué no se pudo guardar en el equipo, y qué hacer. */
function saveProblem(e: unknown) {
  const name = e instanceof Error || e instanceof DOMException ? e.name : ''
  return /Quota/.test(`${name} ${e}`)
    ? 'No queda espacio en este computador: libera espacio e inténtalo de nuevo.'
    : 'Inténtalo de nuevo. Si sigue, cierra y abre la app.'
}

/** Texto del informe con autoguardado local (medio segundo después de dejar de escribir). */
function useAutosavedReport(initial: Consultation) {
  const store = useStorage()
  const [text, setText] = useState(initial.report ?? '')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const latest = useRef(initial)
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const value = pending.current
    if (value === null) return Promise.resolve(true)
    pending.current = null
    return saveReport(store, latest.current, value).then(
      (c) => {
        latest.current = c
        setProblem('')
        if (pending.current === null) setSaving(false)
        return true
      },
      (e) => {
        // Lo escrito sigue pendiente: se reintenta al seguir escribiendo, al cambiar de paso o al terminar.
        pending.current ??= value
        setProblem(saveProblem(e))
        return false
      },
    )
  }, [store])

  const change = (value: string) => {
    setText(value)
    setSaving(true)
    pending.current = value
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 500)
  }

  // Al salir de la pantalla, guardar lo pendiente.
  useEffect(() => () => void flush(), [flush])

  /** Toma un texto ya guardado (por ejemplo, al aplicar una plantilla). */
  const load = useCallback((c: Consultation) => {
    clearTimeout(timer.current)
    pending.current = null
    latest.current = c
    setText(c.report ?? '')
  }, [])

  /** Toma una versión más nueva que llegó de otro PC, si aquí no hay nada sin guardar. */
  const adopt = useCallback(
    (c: Consultation) => {
      if (pending.current !== null || saving || c.updatedAt <= latest.current.updatedAt) return false
      load(c)
      return true
    },
    [saving, load],
  )

  return { text, saving, problem, change, flush, load, adopt }
}

/** Miniatura que solo se mira (paso Fotos e Informe). */
function PhotoThumb({
  photo,
  n,
  position,
  fresh,
}: {
  photo: Photo
  n: number
  position?: number
  fresh?: boolean
}) {
  const url = usePhotoUrl(photo.id)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!fresh) return
    ref.current?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [fresh])
  const name = `Foto ${n}${photo.label ? `: ${photo.label}` : ''}`
  return (
    <div
      ref={ref}
      role="img"
      className={fresh ? 'thumb thumb--view thumb--new' : 'thumb thumb--view'}
      aria-label={name}
      title={photo.label}
    >
      {url && <img src={url} alt="" />}
      {position && <span className="thumb__badge">{position}</span>}
      {fresh && <span className="thumb__new">Recién tomada</span>}
    </div>
  )
}

function PhotoToggle({
  photo,
  n,
  position,
  onToggle,
  onZoom,
}: {
  photo: Photo
  n: number
  position?: number
  onToggle: () => void
  onZoom: () => void
}) {
  const url = usePhotoUrl(photo.id)
  return (
    <div className="pick">
      <button
        type="button"
        className="thumb"
        aria-pressed={photo.selected}
        aria-label={`Foto ${n}${photo.label ? `: ${photo.label}` : ''}`}
        title={photo.label}
        onClick={onToggle}
      >
        {url && <img src={url} alt="" />}
        {position ? (
          <span className="thumb__badge">{position}</span>
        ) : (
          <span className="thumb__box" aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        id={`ampliar-${photo.id}`}
        className="pick__zoom"
        aria-label={`Ampliar foto ${n}`}
        onClick={onZoom}
      >
        Ampliar
      </button>
    </div>
  )
}

function ReportPhotoRow({
  photo,
  n,
  first,
  last,
  onZoom,
  onMove,
  onLabel,
}: {
  photo: Photo
  n: number
  first: boolean
  last: boolean
  onZoom: () => void
  onMove: (dir: -1 | 1) => void
  onLabel: (label: string) => void
}) {
  const url = usePhotoUrl(photo.id)
  const [label, setLabel] = useState(photo.label ?? '')
  // El rótulo también se escribe desde la foto en grande: al cambiar allá, se ve acá.
  const [stored, setStored] = useState(photo.label)
  if (photo.label !== stored) {
    setStored(photo.label)
    setLabel(photo.label ?? '')
  }
  return (
    <li className="report-photo">
      <button
        type="button"
        id={`rotular-${photo.id}`}
        className="report-photo__img"
        aria-label={`Ver en grande la foto ${n} del informe`}
        title="Ver en grande"
        onClick={onZoom}
      >
        {url && <img src={url} alt="" />}
        <span className="report-photo__zoom" aria-hidden="true">
          <Icon name="zoom" />
        </span>
      </button>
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
