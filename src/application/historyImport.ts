import type { Consultation } from '../domain/consultation'
import {
  analyzeReport,
  findKind,
  IMPORTED_KIND,
  type DateSource,
  type ReportFacts,
} from '../domain/historyImport'
import { LIMITS, type Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'

/**
 * Importar historial (#62): lee los PDF de una carpeta, los agrupa por RUN y los guarda como
 * consultas antiguas del perfil activo. Los archivos originales solo se leen, nunca se tocan.
 */

/** Un archivo de la carpeta elegida. `path`: ruta dentro de la carpeta (solo para mostrar). */
export interface SourceFile {
  path: string
  name: string
  lastModified: number
  read(): Promise<ArrayBuffer>
}

export type Problem = 'sin-texto' | 'sin-run' | 'varios-run' | 'no-se-pudo-abrir'

export const PROBLEM_LABEL: Record<Problem, string> = {
  'sin-texto': 'Sin texto (¿escaneado?)',
  'sin-run': 'No tiene un RUN válido',
  'varios-run': 'Tiene más de un RUN',
  'no-se-pudo-abrir': 'No se pudo abrir',
}

export interface ScannedReport {
  file: SourceFile
  /** Huella del contenido: el mismo PDF en dos carpetas, o ya importado, no se repite. */
  hash: string
  facts?: ReportFacts
  kind: string
}

export interface ScanResult {
  reports: ScannedReport[]
  /** Archivos que no son PDF (se ignoran). */
  skipped: number
}

export function isPdf(name: string) {
  return /\.pdf$/i.test(name)
}

async function sha256(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Lee cada PDF (uno a la vez, para no llenar la memoria). Un PDF dañado no frena a los demás. */
export async function scanFiles(
  files: SourceFile[],
  opts: {
    extractText: (data: ArrayBuffer) => Promise<string>
    /** Nombres de las plantillas del perfil, para reconocer el tipo de examen. */
    kinds?: string[]
    onProgress?: (done: number, total: number) => void
    signal?: AbortSignal
    today?: Date
  },
): Promise<ScanResult> {
  const pdfs = files.filter((f) => isPdf(f.name))
  const reports: ScannedReport[] = []
  for (const [i, file] of pdfs.entries()) {
    if (opts.signal?.aborted) break
    opts.onProgress?.(i, pdfs.length)
    let data: ArrayBuffer
    try {
      data = await file.read()
    } catch {
      // Sin permiso o se movió mientras se leía: queda para revisar, nunca se pierde de vista.
      reports.push({ file, hash: `sin-leer:${file.path}`, kind: IMPORTED_KIND })
      continue
    }
    const hash = await sha256(data)
    try {
      const text = await opts.extractText(data)
      const facts = analyzeReport(text, file.name, file.lastModified, opts.today)
      reports.push({ file, hash, facts, kind: findKind(text, opts.kinds ?? []) ?? IMPORTED_KIND })
    } catch {
      reports.push({ file, hash, kind: IMPORTED_KIND })
    }
  }
  opts.onProgress?.(pdfs.length, pdfs.length)
  return { reports, skipped: files.length - pdfs.length }
}

export interface PlanReport {
  report: ScannedReport
  date: string
  dateSource: DateSource
}

export interface PlanPatient {
  runBody: number
  name: string
  /** Ya está en el perfil: se le agregan los informes y no se toca su ficha. */
  existingId?: string
  reports: PlanReport[]
}

export interface ReviewItem {
  report: ScannedReport
  problem: Problem
  /** RUN posibles (cuando tiene más de uno). */
  candidates: number[]
  suggestedName?: string
}

export interface ImportPlan {
  patients: PlanPatient[]
  review: ReviewItem[]
  /** Repetidos dentro de la carpeta o ya importados antes. */
  duplicates: ScannedReport[]
  /** RUN que aparece en casi todos los informes (el del médico): no se usa para agrupar. */
  ignoredRuns: number[]
  /** Pacientes del perfil, por RUN. */
  known: Map<number, { id: string; name: string }>
}

function mostCommon(values: (string | undefined)[]): string | undefined {
  const count = new Map<string, number>()
  for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
}

/** Arma la propuesta de importación. No guarda nada. */
export async function buildPlan(
  store: StoragePort,
  scan: ScanResult,
  profileId: string | undefined,
): Promise<ImportPlan> {
  const known = new Map<number, { id: string; name: string }>()
  const imported = new Set<string>()
  for (const p of await store.listPatients(profileId)) {
    known.set(p.runBody, { id: p.id, name: p.name })
    for (const c of await store.listConsultations(p.id)) if (c.imported) imported.add(c.imported.hash)
  }

  const duplicates: ScannedReport[] = []
  const unique: ScannedReport[] = []
  for (const r of scan.reports) {
    if (imported.has(r.hash)) duplicates.push(r)
    else {
      imported.add(r.hash)
      unique.push(r)
    }
  }

  // El RUN del médico suele ir en todos sus informes (firma, membrete).
  // Se cuenta sobre toda la carpeta (también lo ya importado), para que el resultado no cambie.
  const withText = scan.reports.filter((r) => r.facts && !r.facts.noText)
  const seen = new Map<number, number>()
  const partners = new Map<number, Set<number>>()
  for (const r of withText) {
    const bodies = r.facts!.runs.map((c) => c.body)
    for (const b of bodies) {
      seen.set(b, (seen.get(b) ?? 0) + 1)
      const set = partners.get(b) ?? new Set()
      for (const other of bodies) if (other !== b) set.add(other)
      partners.set(b, set)
    }
  }
  // Va en muchos informes y junto a RUN de pacientes distintos: no es de un paciente.
  const ignoredRuns = [...seen]
    .filter(([b, n]) => n >= 3 && n >= withText.length / 2 && partners.get(b)!.size >= 2)
    .map(([b]) => b)

  const groups = new Map<number, ScannedReport[]>()
  const review: ReviewItem[] = []
  for (const r of unique) {
    const facts = r.facts
    const suggestedName = facts?.name ?? facts?.fileName
    if (!facts) {
      review.push({ report: r, problem: 'no-se-pudo-abrir', candidates: [], suggestedName })
      continue
    }
    if (facts.noText) {
      review.push({ report: r, problem: 'sin-texto', candidates: [], suggestedName })
      continue
    }
    const runs = facts.runs.filter((c) => !ignoredRuns.includes(c.body))
    const labeled = runs.filter((c) => c.labeled)
    const chosen = labeled.length === 1 ? labeled[0] : runs.length === 1 ? runs[0] : undefined
    if (!chosen) {
      review.push({
        report: r,
        problem: runs.length ? 'varios-run' : 'sin-run',
        candidates: runs.map((c) => c.body),
        suggestedName,
      })
      continue
    }
    groups.set(chosen.body, [...(groups.get(chosen.body) ?? []), r])
  }

  const patients = [...groups].map(([runBody, reports]) => {
    const existing = known.get(runBody)
    const name =
      existing?.name ??
      mostCommon(reports.map((r) => r.facts?.name)) ??
      mostCommon(reports.map((r) => r.facts?.fileName)) ??
      ''
    return {
      runBody,
      name,
      ...(existing ? { existingId: existing.id } : {}),
      reports: reports.map(toPlanReport).sort((a, b) => b.date.localeCompare(a.date)),
    }
  })
  patients.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.runBody - b.runBody)
  return { patients, review, duplicates, ignoredRuns, known }
}

function toPlanReport(report: ScannedReport): PlanReport {
  return {
    report,
    date: report.facts?.date ?? new Date(report.file.lastModified).toISOString().slice(0, 10),
    dateSource: report.facts?.dateSource ?? 'fecha del archivo',
  }
}

/** Lo que el médico asignó a mano en "Por revisar": RUN y, si es paciente nuevo, nombre. */
export type Assignment = { runBody: number; name: string }

/** Une la propuesta con lo asignado a mano. Lo que quedó sin asignar no se importa. */
export function withAssignments(plan: ImportPlan, assigned: Map<ScannedReport, Assignment>): PlanPatient[] {
  const byRun = new Map(plan.patients.map((p) => [p.runBody, { ...p, reports: [...p.reports] }]))
  for (const item of plan.review) {
    const a = assigned.get(item.report)
    if (!a) continue
    const existing = plan.known.get(a.runBody)
    const group = byRun.get(a.runBody) ?? {
      runBody: a.runBody,
      name: existing?.name ?? a.name,
      ...(existing ? { existingId: existing.id } : {}),
      reports: [],
    }
    group.reports.push(toPlanReport(item.report))
    byRun.set(a.runBody, group)
  }
  return [...byRun.values()]
}

export interface ImportResult {
  patients: number
  reports: number
  errors: string[]
}

/** Nombre válido para una ficha: sin espacios repetidos y con el largo máximo. */
export function cleanPatientName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name)
}

/**
 * Guarda los pacientes y sus informes en el perfil. Con el almacenamiento que respalda
 * (SyncingStorage), cada consulta y su PDF quedan en la bandeja para subir a Drive.
 */
export async function commitImport(
  store: StoragePort,
  patients: PlanPatient[],
  opts: { profileId?: string; now?: Date; onProgress?: (done: number, total: number) => void },
): Promise<ImportResult> {
  const now = (opts.now ?? new Date()).toISOString()
  const result: ImportResult = { patients: 0, reports: 0, errors: [] }
  const total = patients.reduce((n, p) => n + p.reports.length, 0)
  let done = 0
  for (const plan of patients) {
    const name = cleanPatientName(plan.name)
    let patientId = plan.existingId ?? (await store.findPatientByRun(plan.runBody, opts.profileId))?.id
    if (!patientId) {
      if (!name) {
        result.errors.push(`Falta el nombre del paciente con ${plan.reports.length} informe(s).`)
        done += plan.reports.length
        continue
      }
      const patient: Patient = {
        id: crypto.randomUUID(),
        ...(opts.profileId ? { profileId: opts.profileId } : {}),
        runBody: plan.runBody,
        name,
        createdAt: now,
        updatedAt: now,
      }
      try {
        await store.savePatient(patient)
      } catch {
        result.errors.push(`No se pudo guardar a ${name}.`)
        done += plan.reports.length
        continue
      }
      patientId = patient.id
      result.patients++
    }
    for (const r of plan.reports) {
      opts.onProgress?.(done++, total)
      try {
        const data = await r.report.file.read()
        const c: Consultation = {
          id: crypto.randomUUID(),
          patientId,
          ...(opts.profileId ? { profileId: opts.profileId } : {}),
          date: r.date,
          kind: r.report.kind,
          status: 'terminada',
          imported: { fileName: r.report.file.name, hash: r.report.hash },
          createdAt: now,
          updatedAt: now,
        }
        await store.saveConsultation(c)
        await store.saveReportFile(c.id, new Blob([data], { type: 'application/pdf' }))
        result.reports++
      } catch {
        result.errors.push(`No se pudo importar ${r.report.file.path}.`)
      }
    }
  }
  opts.onProgress?.(total, total)
  return result
}
