import { checkDigit, checkRun, cleanRun } from '../domain/run'
import { parseBirthDate, type BirthParts } from '../domain/birthDate'
import { isValidEmail, LIMITS, normalizeText, type Insurance, type Patient } from '../domain/patient'
import { DEFAULT_PHONE_CODE, joinPhone } from '../domain/phone'
import type { StoragePort } from '../ports/StoragePort'

export interface PatientInput {
  run: string
  name: string
  birth?: BirthParts
  insurance?: Insurance
  insuranceOther?: string
  email?: string
  phoneCode?: string
  phoneNumber?: string
}

export type FieldErrors = Partial<Record<keyof PatientInput, string>>

export type SaveResult =
  { ok: true; patient: Patient } | { ok: false; errors: FieldErrors; existingId?: string }

type Fields = Omit<Patient, 'id' | 'runBody' | 'createdAt' | 'updatedAt'>

function validate(
  input: PatientInput,
  today: Date,
): { errors: FieldErrors; runBody?: number; fields: Fields } {
  const errors: FieldErrors = {}
  const opt = (v?: string) => (v?.trim() ? v.trim().replace(/\s+/g, ' ') : undefined)
  const tooLong = (v: string | undefined, max: number) => (v?.length ?? 0) > max

  const run = checkRun(input.run)
  if (!run.valid) {
    errors.run =
      run.reason === 'verificador'
        ? `RUN inválido: el dígito verificador debería ser ${run.expectedDv}`
        : 'Escribe el RUN completo con dígito verificador'
  }

  const name = opt(input.name)
  if (!name) errors.name = 'Escribe el nombre del paciente'
  else if (tooLong(name, LIMITS.name)) errors.name = `Máximo ${LIMITS.name} caracteres`

  const email = opt(input.email)
  if (tooLong(email, LIMITS.email)) errors.email = `Máximo ${LIMITS.email} caracteres`
  else if (email && !isValidEmail(email)) errors.email = 'Revisa el correo'

  const insuranceOther = input.insurance === 'Otra' ? opt(input.insuranceOther) : undefined
  if (tooLong(insuranceOther, LIMITS.insuranceOther))
    errors.insuranceOther = `Máximo ${LIMITS.insuranceOther} caracteres`

  const birth = parseBirthDate(input.birth ?? { day: '', month: '', year: '' }, today)
  if (!birth.ok) errors.birth = birth.error

  const phone = joinPhone(input.phoneCode ?? DEFAULT_PHONE_CODE, input.phoneNumber ?? '')
  if (!phone.ok) errors.phoneNumber = phone.error
  else if (tooLong(input.phoneNumber?.trim(), LIMITS.phoneNumber))
    errors.phoneNumber = 'Revisa el número de teléfono'

  return {
    errors,
    runBody: run.valid ? run.body : undefined,
    fields: {
      name: name ?? '',
      birthDate: birth.ok ? birth.iso : undefined,
      insurance: input.insurance,
      insuranceOther,
      email,
      phone: phone.ok ? phone.phone : undefined,
    },
  }
}

export async function registerPatient(
  store: StoragePort,
  input: PatientInput,
  now = new Date(),
): Promise<SaveResult> {
  const { errors, runBody, fields } = validate(input, now)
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
    ...fields,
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
  const { errors, runBody, fields } = validate(input, now)
  if (runBody !== undefined && runBody !== current.runBody) {
    const other = await store.findPatientByRun(runBody)
    if (other) return { ok: false, errors: { run: `Ese RUN es de ${other.name}` }, existingId: other.id }
  }
  if (Object.keys(errors).length || runBody === undefined) return { ok: false, errors }
  const patient: Patient = { ...current, runBody, ...fields, updatedAt: now.toISOString() }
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
