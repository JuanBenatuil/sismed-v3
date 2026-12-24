import { isDiscarded, isFinished, type Consultation } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import { checkRun } from '../domain/run'
import { DEFAULT_TEMPLATES, type ReportTemplate } from '../domain/reportTemplate'
import type { StoragePort } from '../ports/StoragePort'
import { startConsultation } from './consultations'
import { registerPatient, updatePatient, type PatientInput, type SaveResult } from './patients'

/** Lo que se sabe del RUN escrito en "Datos del paciente" (#85). */
export type RunLookup =
  | { kind: 'vacio' }
  | { kind: 'invalido'; expectedDv?: string }
  | { kind: 'nuevo' }
  | {
      kind: 'existe'
      patient: Patient
      /** Su consulta más reciente (para avisar cuándo vino). */
      last?: Consultation
      /** Consulta sin terminar, si tiene: se ofrece seguirla. */
      open?: Consultation
    }

/** Busca el RUN entre los pacientes del perfil. Los pacientes casi siempre son nuevos. */
export async function lookupRun(store: StoragePort, run: string, profileId?: string): Promise<RunLookup> {
  if (!run.trim()) return { kind: 'vacio' }
  const r = checkRun(run)
  if (!r.valid) return { kind: 'invalido', expectedDv: r.reason === 'verificador' ? r.expectedDv : undefined }
  const patient = await store.findPatientByRun(r.body, profileId)
  if (!patient) return { kind: 'nuevo' }
  const list = (await store.listConsultations(patient.id)).filter((c) => !isDiscarded(c))
  const open = list.find((c) => !isFinished(c) && !c.imported)
  return { kind: 'existe', patient, last: list.find((c) => c !== open), open }
}

export type StartResult =
  { ok: true; consultation: Consultation; patient: Patient } | Extract<SaveResult, { ok: false }>

/**
 * Guarda los datos del paciente (nuevo o que ya vino) y crea una consulta nueva.
 * Siempre crea una: si tenía otra sin terminar, esa queda en "Sin terminar" (#85).
 */
export async function saveAndStartConsultation(
  store: StoragePort,
  input: PatientInput,
  existing: Patient | undefined,
  now = new Date(),
  profileId?: string,
  template: ReportTemplate = DEFAULT_TEMPLATES[0],
): Promise<StartResult> {
  // Si el RUN ya era de un paciente (y la pantalla no alcanzó a reconocerlo), se usa ese.
  const run = checkRun(input.run)
  const patient = existing ?? (run.valid ? await store.findPatientByRun(run.body, profileId) : undefined)
  const saved = patient
    ? await updatePatient(store, patient.id, input, now)
    : await registerPatient(store, input, now, profileId)
  if (!saved.ok) return saved
  const consultation = await startConsultation(store, saved.patient.id, now, profileId, template)
  return { ok: true, consultation, patient: saved.patient }
}
