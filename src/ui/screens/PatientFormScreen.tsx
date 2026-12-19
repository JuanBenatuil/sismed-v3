import { useState, type FormEvent } from 'react'
import {
  registerPatient,
  updatePatient,
  type FieldErrors,
  type PatientInput,
} from '../../application/patients'
import { INSURANCES, type Insurance, type Patient } from '../../domain/patient'
import { checkRun, formatRun } from '../../domain/run'
import { ScreenHeader } from '../components/ScreenHeader'
import { useStorage } from '../storage'

interface Props {
  /** Si viene, se edita ese paciente; si no, se registra uno nuevo. */
  patient?: Patient
  initialRun?: string
  onSaved: (id: string) => void
  onOpenExisting: (id: string) => void
  onCancel: () => void
}

function runHint(run: string): { text: string; tone: '' | 'ok' | 'error' } {
  const r = checkRun(run)
  if (r.valid) return { text: `RUN válido · ${r.formatted}`, tone: 'ok' }
  if (r.reason === 'verificador')
    return { text: `El dígito verificador debería ser ${r.expectedDv}`, tone: 'error' }
  return { text: 'Con dígito verificador, con o sin puntos', tone: '' }
}

export function PatientFormScreen({ patient, initialRun = '', onSaved, onOpenExisting, onCancel }: Props) {
  const store = useStorage()
  const [form, setForm] = useState<PatientInput>({
    run: patient ? formatRun(patient.runBody) : initialRun,
    name: patient?.name ?? '',
    birthDate: patient?.birthDate ?? '',
    insurance: patient?.insurance,
    email: patient?.email ?? '',
    phone: patient?.phone ?? '',
  })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [existingId, setExistingId] = useState<string>()
  const [saving, setSaving] = useState(false)

  const set = (key: keyof PatientInput) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value || (key === 'insurance' ? undefined : '') }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const result = patient ? await updatePatient(store, patient.id, form) : await registerPatient(store, form)
    setSaving(false)
    if (result.ok) return onSaved(result.patient.id)
    setErrors(result.errors)
    setExistingId(result.existingId)
  }

  const hint = errors.run ? { text: errors.run, tone: 'error' as const } : runHint(form.run)
  const field = (key: keyof PatientInput, label: string, input: React.ReactNode) => (
    <div className="field">
      <label htmlFor={`f-${key}`}>{label}</label>
      {input}
      {errors[key] && <span className="field__hint field__hint--error">{errors[key]}</span>}
    </div>
  )

  return (
    <>
      <ScreenHeader crumb="Pacientes" title={patient ? 'Editar datos' : 'Paciente nuevo'} onBack={onCancel} />
      <div className="content">
        <form
          className="card"
          style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 18 }}
          onSubmit={submit}
          noValidate
        >
          <div className="form-grid">
            <div className="field">
              <label htmlFor="f-run">RUN</label>
              <input
                id="f-run"
                value={form.run}
                onChange={set('run')}
                placeholder="12.345.678-5"
                autoFocus={!patient}
                aria-invalid={hint.tone === 'error'}
                aria-describedby="f-run-hint"
              />
              <span id="f-run-hint" className={`field__hint ${hint.tone ? `field__hint--${hint.tone}` : ''}`}>
                {hint.text}
              </span>
              {existingId && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => onOpenExisting(existingId)}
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
                aria-invalid={!!errors.name}
              />,
            )}
            {field(
              'birthDate',
              'Fecha de nacimiento',
              <input id="f-birthDate" type="date" value={form.birthDate} onChange={set('birthDate')} />,
            )}
            {field(
              'insurance',
              'Previsión',
              <select id="f-insurance" value={form.insurance ?? ''} onChange={set('insurance')}>
                <option value="">Sin indicar</option>
                {INSURANCES.map((i: Insurance) => (
                  <option key={i}>{i}</option>
                ))}
              </select>,
            )}
            {field(
              'email',
              'Correo (para enviar el informe)',
              <input
                id="f-email"
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="paciente@correo.cl"
                aria-invalid={!!errors.email}
              />,
            )}
            {field(
              'phone',
              'Teléfono',
              <input
                id="f-phone"
                type="tel"
                value={form.phone}
                onChange={set('phone')}
                placeholder="+56 9 …"
              />,
            )}
          </div>
          <div className="actions">
            <button type="submit" className="btn" disabled={saving}>
              {patient ? 'Guardar cambios' : 'Guardar paciente'}
            </button>
            <button type="button" className="btn btn--secondary" onClick={onCancel}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
