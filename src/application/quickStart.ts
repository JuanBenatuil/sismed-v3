import type { Consultation } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import { checkDigit, checkRun, cleanRun, type RunCheck } from '../domain/run'
import type { StoragePort } from '../ports/StoragePort'
import { localDate } from './consultations'

/**
 * Qué hacer con lo escrito en el campo de Inicio (#64).
 * - `recientes`: no hay nada escrito; se muestran los pacientes recientes.
 * - `encontrado`: el RUN completo es de un paciente del perfil: Enter empieza la consulta.
 * - `lista`: coincidencias parciales por RUN o por nombre.
 * - `nuevo`: RUN válido que nadie tiene: se muestra el alta rápida.
 * - `invalido`: el dígito verificador no calza.
 * - `incompleto`: parece un RUN pero falta para saber.
 * - `sinResultados`: un nombre que no coincide con nadie.
 */
export type QuickMatch =
  | { kind: 'recientes'; patients: Patient[] }
  | { kind: 'encontrado'; patients: Patient[]; patient: Patient }
  | { kind: 'lista'; patients: Patient[] }
  | { kind: 'nuevo'; patients: []; run: Extract<RunCheck, { valid: true }> }
  | { kind: 'invalido'; patients: []; expectedDv?: string }
  | { kind: 'incompleto'; patients: [] }
  | { kind: 'sinResultados'; patients: [] }

const looksLikeRun = (q: string) => /^[\d.\s-]+[kK]?$/.test(q)
const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** `patients` son los del perfil activo, más recientes primero. */
export function matchQuickQuery(query: string, patients: Patient[]): QuickMatch {
  const q = query.trim()
  if (!q) return { kind: 'recientes', patients }
  if (!looksLikeRun(q)) {
    const text = normalize(q)
    const found = patients.filter((p) => normalize(p.name).includes(text))
    return found.length ? { kind: 'lista', patients: found } : { kind: 'sinResultados', patients: [] }
  }
  const digits = cleanRun(q)
  const run = checkRun(q)
  if (run.valid) {
    const patient = patients.find((p) => p.runBody === run.body)
    if (patient) return { kind: 'encontrado', patients: [patient], patient }
  }
  // Con o sin dígito verificador: "12345678" también encuentra 12.345.678-5.
  const found = patients.filter(
    (p) => `${p.runBody}${checkDigit(p.runBody)}`.startsWith(digits) || String(p.runBody).startsWith(digits),
  )
  if (found.length) return { kind: 'lista', patients: found }
  if (run.valid) return { kind: 'nuevo', patients: [], run }
  if (run.reason === 'verificador' && digits.length >= 8)
    return { kind: 'invalido', patients: [], expectedDv: run.expectedDv }
  return { kind: 'incompleto', patients: [] }
}

/** Paciente a abrir con Enter: el encontrado, o el único de la lista. */
export function quickTarget(m: QuickMatch): Patient | undefined {
  if (m.kind === 'encontrado') return m.patient
  if (m.kind === 'lista' && m.patients.length === 1) return m.patients[0]
  return undefined
}

export interface TodayItem {
  consultation: Consultation
  patient: Patient
}

/** Consultas de hoy del perfil, las más nuevas primero (#64). */
export async function todaysConsultations(
  store: StoragePort,
  profileId: string | undefined,
  now = new Date(),
): Promise<TodayItem[]> {
  const items: TodayItem[] = []
  for (const consultation of await store.listConsultationsOn(localDate(now))) {
    const patient = await store.getPatient(consultation.patientId)
    if (!patient) continue
    const owner = consultation.profileId ?? patient.profileId
    if (profileId && owner !== profileId) continue
    items.push({ consultation, patient })
  }
  return items
}
