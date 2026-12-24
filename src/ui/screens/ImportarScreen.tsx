import { useRef, useState } from 'react'
import {
  buildPlan,
  cleanPatientName,
  commitImport,
  PROBLEM_LABEL,
  scanFiles,
  withAssignments,
  type Assignment,
  type ImportPlan,
  type ImportResult,
  type PlanPatient,
  type ReviewItem,
  type ScannedReport,
  type SourceFile,
} from '../../application/historyImport'
import { pdfTextInBrowser } from '../../adapters/pdf/pdfText'
import { LIMITS } from '../../domain/patient'
import { checkRun, formatRun } from '../../domain/run'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatDate } from '../format'
import { useProfiles } from '../profiles'
import { notifyDataChanged, useStorage } from '../storage'

type Stage =
  | { s: 'inicio' }
  | { s: 'leyendo'; done: number; total: number }
  | { s: 'revision'; plan: ImportPlan; skipped: number }
  | { s: 'importando'; done: number; total: number }
  | { s: 'listo'; result: ImportResult }

/** Archivos de la carpeta elegida (con sus subcarpetas). Solo se leen. */
function toSource(files: FileList): SourceFile[] {
  return [...files].map((f) => ({
    path: f.webkitRelativePath || f.name,
    name: f.name,
    lastModified: f.lastModified,
    read: () => f.arrayBuffer(),
  }))
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function ImportarScreen({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const store = useStorage()
  const profile = useProfiles().active
  const [stage, setStage] = useState<Stage>({ s: 'inicio' })
  const stop = useRef<AbortController | undefined>(undefined)

  const read = async (files: FileList | null) => {
    if (!files?.length) return
    const ctrl = new AbortController()
    stop.current = ctrl
    setStage({ s: 'leyendo', done: 0, total: 0 })
    const scan = await scanFiles(toSource(files), {
      extractText: pdfTextInBrowser,
      kinds: profile?.templates.map((t) => t.name),
      signal: ctrl.signal,
      onProgress: (done, total) => setStage({ s: 'leyendo', done, total }),
    })
    if (ctrl.signal.aborted) return setStage({ s: 'inicio' })
    setStage({ s: 'revision', plan: await buildPlan(store, scan, profile?.id), skipped: scan.skipped })
  }

  const confirm = async (patients: PlanPatient[]) => {
    setStage({ s: 'importando', done: 0, total: 0 })
    const result = await commitImport(store, patients, {
      profileId: profile?.id,
      onProgress: (done, total) => setStage({ s: 'importando', done, total }),
    })
    notifyDataChanged()
    setStage({ s: 'listo', result })
  }

  return (
    <>
      <ScreenHeader title="Importar historial" onBack={stage.s === 'importando' ? undefined : onBack} />
      <div className="content content--fill">
        {stage.s === 'inicio' && <Start profileName={profile?.name} onPick={read} />}
        {stage.s === 'leyendo' && (
          <Progress
            text={
              stage.total
                ? `Leyendo ${stage.done} de ${plural(stage.total, 'PDF', 'PDF')}…`
                : 'Buscando los PDF de la carpeta…'
            }
            done={stage.done}
            total={stage.total}
            onStop={() => stop.current?.abort()}
          />
        )}
        {stage.s === 'revision' && (
          <Review
            plan={stage.plan}
            skipped={stage.skipped}
            onCancel={() => setStage({ s: 'inicio' })}
            onConfirm={confirm}
          />
        )}
        {stage.s === 'importando' && (
          <Progress
            text={`Guardando ${stage.done} de ${plural(stage.total, 'informe', 'informes')}… No cierres la app.`}
            done={stage.done}
            total={stage.total}
          />
        )}
        {stage.s === 'listo' && <Done result={stage.result} onDone={onDone} />}
      </div>
    </>
  )
}

function Start({ profileName, onPick }: { profileName?: string; onPick: (f: FileList | null) => void }) {
  return (
    <section className="card form-card empty">
      <h2 className="card__title">Traer informes antiguos</h2>
      <p className="muted" style={{ margin: 0 }}>
        Elige la carpeta donde están los informes en PDF. Se revisan todas sus subcarpetas, sin importar cómo
        estén ordenadas. Cada informe se agrupa por el RUN del paciente y queda en{' '}
        <strong
          className="truncate"
          style={{ display: 'inline-block', maxWidth: '24ch', verticalAlign: 'bottom' }}
          title={profileName}
        >
          {profileName ?? 'este perfil'}
        </strong>
        .
      </p>
      <p className="muted" style={{ margin: 0 }}>
        Antes de guardar vas a ver una revisión. Los archivos originales no se modifican.
      </p>
      <label className="btn file-picker" style={{ marginTop: 'var(--space-2)' }}>
        Elegir carpeta
        <input
          type="file"
          className="sr-only"
          multiple
          ref={(el) => el?.setAttribute('webkitdirectory', '')}
          onChange={(e) => onPick(e.target.files)}
        />
      </label>
    </section>
  )
}

function Progress({
  text,
  done,
  total,
  onStop,
}: {
  text: string
  done: number
  total: number
  onStop?: () => void
}) {
  return (
    <section className="card form-card empty">
      <p role="status" style={{ margin: 0 }}>
        {text}
      </p>
      <progress className="import-progress" value={done} max={total || 1} />
      {onStop && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={onStop}>
          Detener
        </button>
      )}
    </section>
  )
}

function Review({
  plan,
  skipped,
  onCancel,
  onConfirm,
}: {
  plan: ImportPlan
  skipped: number
  onCancel: () => void
  onConfirm: (patients: PlanPatient[]) => void
}) {
  const [names, setNames] = useState<Map<number, string>>(new Map())
  const [assigned, setAssigned] = useState<Map<ScannedReport, Assignment>>(new Map())
  const patients = withAssignments(plan, assigned).map((p) =>
    p.existingId ? p : { ...p, name: names.get(p.runBody) ?? p.name },
  )
  const reports = patients.reduce((n, p) => n + p.reports.length, 0)
  const newOnes = patients.filter((p) => !p.existingId).length
  const missingName = patients.some((p) => !p.existingId && !cleanPatientName(p.name))
  const pending = plan.review.length - [...assigned.keys()].length

  const assign = (item: ReviewItem, a: Assignment | undefined) => {
    const next = new Map(assigned)
    if (a) next.set(item.report, a)
    else next.delete(item.report)
    setAssigned(next)
  }

  return (
    <div className="import">
      <div className="split split--fill">
        <section className="list split__main import__panel">
          <div className="list__head">
            <h2>Pacientes</h2>
            <span className="muted small">
              {plural(patients.length, 'paciente', 'pacientes')} · {plural(newOnes, 'nuevo', 'nuevos')}
            </span>
          </div>
          <div className="import__scroll">
            {patients.length === 0 && (
              <p className="muted" style={{ padding: 'var(--space-4) 18px', margin: 0 }}>
                No se encontraron informes nuevos con un RUN válido.
              </p>
            )}
            {patients.map((p) => (
              <PatientRow
                key={p.runBody}
                patient={p}
                onName={(name) => setNames(new Map(names).set(p.runBody, name))}
              />
            ))}
          </div>
        </section>
        <section className="list split__side import__panel">
          <div className="list__head">
            <h2>Por revisar</h2>
            <span className="muted small">{plural(plan.review.length, 'archivo', 'archivos')}</span>
          </div>
          <div className="import__scroll">
            {plan.review.length === 0 && (
              <p className="muted" style={{ padding: 'var(--space-4) 18px', margin: 0 }}>
                Todos los informes se pudieron leer.
              </p>
            )}
            {plan.review.map((item) => (
              <ReviewRow
                key={item.report.file.path}
                item={item}
                known={(body) =>
                  plan.known.get(body)?.name ?? plan.patients.find((p) => p.runBody === body)?.name
                }
                onAssign={(a) => assign(item, a)}
              />
            ))}
          </div>
        </section>
      </div>
      <div className="import__foot">
        <p className="muted small" style={{ margin: 0 }}>
          {plural(reports, 'informe', 'informes')} para importar
          {plan.duplicates.length > 0 &&
            ` · ${plural(plan.duplicates.length, 'ya estaba', 'ya estaban')} (se omiten)`}
          {pending > 0 && ` · ${plural(pending, 'sin asignar', 'sin asignar')} (no se importan)`}
          {skipped > 0 && ` · ${plural(skipped, 'archivo no es PDF', 'archivos no son PDF')}`}
          {missingName && ' · Falta el nombre de algún paciente nuevo'}
        </p>
        <div className="actions actions--tight">
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn"
            disabled={reports === 0 || missingName}
            onClick={() => onConfirm(patients)}
          >
            Importar {plural(reports, 'informe', 'informes')}
          </button>
        </div>
      </div>
    </div>
  )
}

function PatientRow({ patient: p, onName }: { patient: PlanPatient; onName: (name: string) => void }) {
  const dates = p.reports.map((r) => r.date).sort()
  const span =
    dates.length > 1
      ? `${formatDate(dates[0])} a ${formatDate(dates.at(-1)!)}`
      : dates[0]
        ? formatDate(dates[0])
        : ''
  const run = formatRun(p.runBody)
  return (
    <div className="row import__row">
      <span className="row__main">
        {p.existingId ? (
          <span className="row__name truncate" title={p.name}>
            {p.name}
          </span>
        ) : (
          <label className="import__name">
            <span className="sr-only">Nombre del paciente con RUN {run}</span>
            <input
              value={p.name}
              maxLength={LIMITS.name}
              placeholder="Escribe el nombre"
              aria-invalid={!cleanPatientName(p.name)}
              onChange={(e) => onName(e.target.value)}
            />
          </label>
        )}
        <span
          className="row__sub muted small truncate"
          title={p.reports.map((r) => r.report.file.path).join('\n')}
        >
          RUN {run} · {plural(p.reports.length, 'informe', 'informes')} · {span}
        </span>
      </span>
      <span className="row__meta">{p.existingId ? 'Ya registrado' : 'Nuevo'}</span>
    </div>
  )
}

function ReviewRow({
  item,
  known,
  onAssign,
}: {
  item: ReviewItem
  known: (body: number) => string | undefined
  onAssign: (a: Assignment | undefined) => void
}) {
  const [run, setRun] = useState('')
  const [name, setName] = useState(item.suggestedName ?? '')
  const check = checkRun(run)
  const knownName = check.valid ? known(check.body) : undefined
  const update = (nextRun: string, nextName: string) => {
    setRun(nextRun)
    setName(nextName)
    const c = checkRun(nextRun)
    onAssign(c.valid ? { runBody: c.body, name: known(c.body) ?? cleanPatientName(nextName) } : undefined)
  }
  const open = () => {
    void item.report.file.read().then((data) => {
      const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }))
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    })
  }

  return (
    <div className="import__review">
      <div className="import__review-head">
        <span className="truncate" title={item.report.file.path}>
          {item.report.file.path}
        </span>
        <button type="button" className="link" onClick={open}>
          Ver PDF
        </button>
      </div>
      <span className="status status--warn">{PROBLEM_LABEL[item.problem]}</span>
      {item.candidates.length > 0 && (
        <span className="muted small">
          Puede ser:{' '}
          {item.candidates.map((b, i) => (
            <span key={b}>
              {i > 0 && ', '}
              <button type="button" className="link" onClick={() => update(formatRun(b), name)}>
                {formatRun(b)}
              </button>
            </span>
          ))}
        </span>
      )}
      <div className="inline-inputs">
        <label>
          <span className="sr-only">RUN del paciente de {item.report.file.name}</span>
          <input
            value={run}
            maxLength={12}
            placeholder="RUN del paciente"
            aria-invalid={run.trim() !== '' && !check.valid}
            onChange={(e) => update(e.target.value, name)}
          />
        </label>
        {check.valid && !knownName && (
          <label>
            <span className="sr-only">Nombre del paciente</span>
            <input
              value={name}
              maxLength={LIMITS.name}
              placeholder="Nombre"
              onChange={(e) => update(run, e.target.value)}
            />
          </label>
        )}
      </div>
      {check.valid && knownName && (
        <span className="field__hint field__hint--ok truncate" title={knownName}>
          Va a {knownName}
        </span>
      )}
      {run.trim() !== '' && !check.valid && (
        <span className="field__hint field__hint--error">Revisa el RUN</span>
      )}
    </div>
  )
}

function Done({ result, onDone }: { result: ImportResult; onDone: () => void }) {
  return (
    <section className="card form-card empty">
      <h2 className="card__title">Listo</h2>
      <p style={{ margin: 0 }} role="status">
        Se importaron {plural(result.reports, 'informe', 'informes')}
        {result.patients > 0 && ` y ${plural(result.patients, 'paciente nuevo', 'pacientes nuevos')}`}. Quedan
        guardados en este equipo y se suben a la nube solos: el avance se ve al pie del menú. Puedes seguir
        trabajando o cerrar la app; la subida continúa al volver a abrirla.
      </p>
      {result.errors.length > 0 && (
        <ul className="field__hint field__hint--error" style={{ margin: 0, paddingLeft: '1.2em' }}>
          {result.errors.slice(0, 8).map((e) => (
            <li key={e}>{e}</li>
          ))}
          {result.errors.length > 8 && <li>Y {result.errors.length - 8} más.</li>}
        </ul>
      )}
      <button type="button" className="btn" onClick={onDone}>
        Ver pacientes
      </button>
    </section>
  )
}
