import { useState, type FormEvent, type ReactNode } from 'react'
import {
  registerPatient,
  updatePatient,
  type FieldErrors,
  type PatientInput,
} from '../../application/patients'
import { MONTHS, splitBirthDate, type BirthParts } from '../../domain/birthDate'
import { ageOn, INSURANCES, LIMITS, type Insurance, type Patient } from '../../domain/patient'
import { splitPhone } from '../../domain/phone'
import { parseBirthDate } from '../../domain/birthDate'
import { checkRun, formatRun } from '../../domain/run'
import { ScreenHeader } from '../components/ScreenHeader'
import { draftKeys, useDraft } from '../drafts'
import { useProfiles } from '../profiles'
import { useStorage } from '../storage'

interface Props {
  /** Si viene, se edita ese paciente; si no, se registra uno nuevo. */
  patient?: Patient
  initialRun?: string
  onSaved: (id: string) => void
  onOpenExisting: (id: string) => void
  onCancel: () => void
}

type Hint = { text: string; tone: '' | 'ok' | 'error' }

function runHint(run: string): Hint {
  const r = checkRun(run)
  if (r.valid) return { text: `RUN válido · ${r.formatted}`, tone: 'ok' }
  if (r.reason === 'verificador')
    return { text: `El dígito verificador debería ser ${r.expectedDv}`, tone: 'error' }
  return { text: 'Con dígito verificador, con o sin puntos', tone: '' }
}

function birthHint(birth: BirthParts, today: Date): Hint {
  const r = parseBirthDate(birth, today)
  if (r.ok && r.iso) return { text: `${ageOn(r.iso, today)} años`, tone: 'ok' }
  if (!r.ok && birth.year.length === 4 && birth.day && birth.month) return { text: r.error, tone: 'error' }
  return { text: '', tone: '' }
}

const digitsOnly = (v: string) => v.replace(/\D/g, '')

export function PatientFormScreen({ patient, initialRun = '', onSaved, onOpenExisting, onCancel }: Props) {
  const store = useStorage()
  const { active } = useProfiles()
  const [today] = useState(() => new Date())
  const phone = splitPhone(patient?.phone)
  const [form, setForm, discard] = useDraft<PatientInput>(
    draftKeys.patient(active?.id, patient?.id),
    () => ({
      run: patient ? formatRun(patient.runBody) : initialRun,
      name: patient?.name ?? '',
      birth: splitBirthDate(patient?.birthDate),
      insurance: patient?.insurance,
      insuranceOther: patient?.insuranceOther ?? '',
      email: patient?.email ?? '',
      phoneCode: phone.code,
      phoneNumber: phone.number,
    }),
    // Si se viene de buscar otro RUN, manda lo buscado.
    { accept: (d) => !initialRun || d.run === initialRun },
  )
  const [errors, setErrors] = useState<FieldErrors>({})
  const [existingId, setExistingId] = useState<string>()
  const [saving, setSaving] = useState(false)

  const set =
    (key: keyof PatientInput, transform: (v: string) => string = (v) => v) =>
    (e: { target: { value: string } }) =>
      setForm((f) => ({ ...f, [key]: transform(e.target.value) }))
  const setBirth =
    (key: keyof BirthParts, transform: (v: string) => string = (v) => v) =>
    (e: { target: { value: string } }) =>
      setForm((f) => ({ ...f, birth: { ...f.birth!, [key]: transform(e.target.value) } }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const result = patient
      ? await updatePatient(store, patient.id, form)
      : await registerPatient(store, form, new Date(), active?.id)
    setSaving(false)
    if (result.ok) {
      discard()
      return onSaved(result.patient.id)
    }
    setErrors(result.errors)
    setExistingId(result.existingId)
  }

  // Solo "Cancelar" bota lo escrito; la flecha de volver lo deja ahí.
  const cancel = () => {
    discard()
    onCancel()
  }
  const runH: Hint = errors.run ? { text: errors.run, tone: 'error' } : runHint(form.run)
  const birthH: Hint = errors.birth ? { text: errors.birth, tone: 'error' } : birthHint(form.birth!, today)
  const hintEl = (id: string, h: Hint) =>
    h.text && (
      <span id={id} className={`field__hint ${h.tone ? `field__hint--${h.tone}` : ''}`}>
        {h.text}
      </span>
    )
  const error = (key: keyof PatientInput) =>
    errors[key] && <span className="field__hint field__hint--error">{errors[key]}</span>
  const field = (key: keyof PatientInput, label: string, input: ReactNode) => (
    <div className="field">
      <label htmlFor={`f-${key}`}>{label}</label>
      {input}
      {error(key)}
    </div>
  )

  return (
    <>
      <ScreenHeader title={patient ? 'Editar datos' : 'Paciente nuevo'} onBack={onCancel} />
      <div className="content">
        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="f-run">RUN</label>
              <input
                id="f-run"
                value={form.run}
                onChange={set('run')}
                placeholder="12.345.678-5"
                maxLength={12}
                autoFocus={!patient}
                aria-invalid={runH.tone === 'error'}
                aria-describedby="f-run-hint"
              />
              {hintEl('f-run-hint', runH)}
              {existingId && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => {
                    discard()
                    onOpenExisting(existingId)
                  }}
                >
                  Abrir ficha existente
                </button>
              )}
            </div>
            {field(
              'name',
              'Nombre completo',
              <input
                id="f-name"
                value={form.name}
                onChange={set('name')}
                placeholder="Nombre y apellidos"
                maxLength={LIMITS.name}
                aria-invalid={!!errors.name}
              />,
            )}

            <fieldset className="field fieldset" aria-describedby="f-birth-hint">
              <legend>Fecha de nacimiento</legend>
              <div className="inline-inputs">
                <input
                  aria-label="Día"
                  placeholder="Día"
                  inputMode="numeric"
                  maxLength={2}
                  value={form.birth!.day}
                  onChange={setBirth('day', digitsOnly)}
                  className="input--day"
                />
                <select aria-label="Mes" value={form.birth!.month} onChange={setBirth('month')}>
                  <option value="">Mes</option>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={String(i + 1)}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Año"
                  placeholder="Año"
                  inputMode="numeric"
                  maxLength={4}
                  value={form.birth!.year}
                  onChange={setBirth('year', digitsOnly)}
                  className="input--year"
                />
              </div>
              {hintEl('f-birth-hint', birthH)}
            </fieldset>

            <div className="field">
              <label htmlFor="f-insurance">Previsión</label>
              <div className="inline-inputs">
                <select
                  id="f-insurance"
                  value={form.insurance ?? ''}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, insurance: (e.target.value || undefined) as Insurance }))
                  }
                >
                  <option value="">Sin indicar</option>
                  {form.insurance === 'Isapre' && <option>Isapre</option>}
                  {INSURANCES.map((i) => (
                    <option key={i}>{i}</option>
                  ))}
                </select>
                {form.insurance === 'Otra' && (
                  <input
                    aria-label="¿Cuál previsión?"
                    placeholder="¿Cuál?"
                    value={form.insuranceOther}
                    onChange={set('insuranceOther')}
                    maxLength={LIMITS.insuranceOther}
                    autoFocus
                  />
                )}
              </div>
              {error('insuranceOther')}
            </div>

            {field(
              'email',
              'Correo (para enviar el informe)',
              <input
                id="f-email"
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="paciente@correo.cl"
                maxLength={LIMITS.email}
                aria-invalid={!!errors.email}
              />,
            )}

            <fieldset className="field fieldset">
              <legend>Teléfono</legend>
              <div className="inline-inputs">
                <input
                  aria-label="Código de país"
                  value={form.phoneCode}
                  onChange={set('phoneCode', (v) => '+' + digitsOnly(v))}
                  maxLength={LIMITS.phoneCode}
                  className="input--code"
                />
                <input
                  aria-label="Número de teléfono"
                  type="tel"
                  value={form.phoneNumber}
                  onChange={set('phoneNumber')}
                  placeholder="Número"
                  maxLength={LIMITS.phoneNumber}
                  aria-invalid={!!errors.phoneNumber}
                />
              </div>
              {error('phoneNumber')}
            </fieldset>
          </div>
          <div className="actions">
            <button type="submit" className="btn" disabled={saving}>
              {patient ? 'Guardar cambios' : 'Guardar paciente'}
            </button>
            <button type="button" className="btn btn--secondary" onClick={cancel}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
