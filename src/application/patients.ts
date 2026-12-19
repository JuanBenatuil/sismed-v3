import { checkDigit, checkRun, cleanRun } from '../domain/run'
import { isValidEmail, normalizeText, type Insurance, type Patient } from '../domain/patient'
import type { StoragePort } from '../ports/StoragePort'

export interface PatientInput {
  run: string
  name: string
  birthDate?: string
  insurance?: Insurance
  email?: string
  phone?: string
}

export type FieldErrors = Partial<Record<keyof PatientInput, string>>

export type SaveResult =
  { ok: true; patient: Patient } | { ok: false; errors: FieldErrors; existingId?: string }

function validate(input: PatientInput): { errors: FieldErrors; runBody?: number } {
  const errors: FieldErrors = {}
  const run = checkRun(input.run)
  if (!run.valid) {
    errors.run =
      run.reason === 'verificador'
        ? `RUN inválido: el dígito verificador debería ser ${run.expectedDv}`
        : 'Escribe el RUN completo con dígito verificador'
  }
  if (!input.name.trim()) errors.name = 'Escribe el nombre del paciente'
  if (input.email?.trim() && !isValidEmail(input.email)) errors.email = 'Revisa el correo'
  return { errors, runBody: run.valid ? run.body : undefined }
}

function clean(input: PatientInput) {
  const opt = (v?: string) => (v?.trim() ? v.trim() : undefined)
  return {
    name: input.name.trim().replace(/\s+/g, ' '),
    birthDate: opt(input.birthDate),
    insurance: input.insurance,
    email: opt(input.email),
    phone: opt(input.phone),
  }
}

export async function registerPatient(
  store: StoragePort,
  input: PatientInput,
  now = new Date(),
): Promise<SaveResult> {
  const { errors, runBody } = validate(input)
  if (runBody !== undefined) {
    const existing = await store.findPatientByRun(runBody)
    if (existing)
      return { ok: false, errors: { run: `Ya existe: ${existing.name}` }, existingId: existing.id }
  }
  if (Object.keys(errors).length || runBody === undefined) return { ok: false, errors }
  const stamp = now.toISOString()
  const patient: Patient = {
    id: crypto.randomUUID(),
    runBody,
    ...clean(input),
    createdAt: stamp,
    updatedAt: stamp,
  }
  await store.savePatient(patient)
  return { ok: true, patient }
}

export async function updatePatient(
  store: StoragePort,
  id: string,
  input: PatientInput,
  now = new Date(),
): Promise<SaveResult> {
  const current = await store.getPatient(id)
  if (!current) return { ok: false, errors: { name: 'El paciente ya no existe' } }
  const { errors, runBody } = validate(input)
  if (runBody !== undefined && runBody !== current.runBody) {
    const other = await store.findPatientByRun(runBody)
    if (other) return { ok: false, errors: { run: `Ese RUN es de ${other.name}` }, existingId: other.id }
  }
  if (Object.keys(errors).length || runBody === undefined) return { ok: false, errors }
  const patient: Patient = { ...current, runBody, ...clean(input), updatedAt: now.toISOString() }
  await store.savePatient(patient)
  return { ok: true, patient }
}

/** Busca por RUN (con o sin puntos, guion o dígito verificador) o por nombre (sin tildes). Vacío = recientes. */
export async function searchPatients(store: StoragePort, query: string): Promise<Patient[]> {
  const all = await store.listPatients()
  const q = query.trim()
  if (!q) return all
  if (/^[\d.\s-]+[kK]?$/.test(q)) {
    const digits = cleanRun(q)
    return all.filter((p) => `${p.runBody}${checkDigit(p.runBody)}`.includes(digits))
  }
  const text = normalizeText(q)
  return all.filter((p) => normalizeText(p.name).includes(text))
}
