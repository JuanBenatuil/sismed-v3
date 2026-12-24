import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { lookupRun, saveAndStartConsultation } from '../../application/newConsultation'
import type { FieldErrors, PatientInput } from '../../application/patients'
import { MONTHS, splitBirthDate, type BirthParts } from '../../domain/birthDate'
import { isUnsent } from '../../domain/consultation'
import { INSURANCES, LIMITS, type Insurance, type Patient } from '../../domain/patient'
import { splitPhone } from '../../domain/phone'
import { checkRun, cleanRun, formatRun } from '../../domain/run'
import { suggestSalutation } from '../../domain/salutation'
import { SalutationButtons, SalutationHint } from '../components/SalutationPicker'
import { ScreenHeader } from '../components/ScreenHeader'
import { StageLabel } from '../components/StageLabel'
import { draftKeys, useDraft } from '../drafts'
import { focusInvalid } from '../focusInvalid'
import { formatDate, formatTime } from '../format'
import { useProfiles } from '../profiles'
import { useLoad, useStorage } from '../storage'

const digitsOnly = (v: string) => v.replace(/\D/g, '')

const LATER_STEPS = ['Fotos', 'Elegir fotos', 'Informe', 'Envío']

const emptyForm = (run = ''): PatientInput => ({
  run,
  name: '',
  email: '',
  birth: { day: '', month: '', year: '' },
  insurance: undefined,
  insuranceOther: '',
})

/** Datos del paciente que ya vino: se rellenan para revisarlos (se conserva su teléfono). */
function formFrom(p: Patient, run: string): PatientInput {
  const phone = splitPhone(p.phone)
  return {
    run,
    name: p.name,
    email: p.email ?? '',
    salutation: p.salutation ?? '',
    birth: splitBirthDate(p.birthDate),
    insurance: p.insurance,
    insuranceOther: p.insuranceOther ?? '',
    phoneCode: phone.code,
    phoneNumber: phone.number,
  }
}

/**
 * Nueva consulta, paso previo a las fotos (#85): el RUN primero. Casi siempre el paciente es
 * nuevo; si ya vino, sus datos se rellenan, y si tiene una consulta sin terminar se ofrece seguirla.
 */
export function NuevaConsultaScreen({
  initialRun = '',
  onStarted,
  onContinue,
  onCancel,
}: {
  initialRun?: string
  /** Consulta creada: va a Fotos. */
  onStarted: (consultationId: string, patientId: string) => void
  /** Seguir la consulta sin terminar del paciente. */
  onContinue: (consultationId: string, patientId: string) => void
  onCancel: () => void
}) {
  const store = useStorage()
  const { active } = useProfiles()
  const profileId = active?.id
  const [today] = useState(() => new Date())
  type Draft = { form: PatientInput; filledId?: string }
  const [{ form, filledId }, setDraft, discard] = useDraft<Draft>(
    draftKeys.consultation(profileId, initialRun),
    () => ({ form: emptyForm(initialRun) }),
    {
      // Si solo se rellenó solo con la ficha, se guarda el RUN: al volver se rellena al día.
      normalize: (d): Draft =>
        existing && JSON.stringify(d.form) === JSON.stringify(formFrom(existing.patient, d.form.run))
          ? { form: emptyForm(d.form.run) }
          : d,
    },
  )
  const setForm = (next: (f: PatientInput) => PatientInput) => setDraft((d) => ({ ...d, form: next(d.form) }))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (Object.keys(errors).length) focusInvalid(formRef.current)
  }, [errors])

  const found = useLoad((s) => lookupRun(s, form.run, profileId), `${profileId}|${cleanRun(form.run)}`)
  const existing = found?.kind === 'existe' ? found : undefined

  // Al reconocer el RUN se rellenan los datos; si el RUN cambia a uno nuevo, se limpian.
  useEffect(() => {
    if (existing && existing.patient.id !== filledId) {
      setDraft((d) => ({ form: formFrom(existing.patient, d.form.run), filledId: existing.patient.id }))
      setErrors({})
    } else if (!existing && filledId && found) {
      setDraft((d) => ({ form: emptyForm(d.form.run) }))
    }
  }, [existing, filledId, found, setDraft])

  const set =
    (key: keyof PatientInput, transform: (v: string) => string = (v) => v) =>
    (e: { target: { value: string } }) =>
      setForm((f) => ({ ...f, [key]: transform(e.target.value) }))
  const setBirth =
    (key: keyof BirthParts, transform: (v: string) => string = (v) => v) =>
    (e: { target: { value: string } }) =>
      setForm((f) => ({ ...f, birth: { ...f.birth!, [key]: transform(e.target.value) } }))

  const suggestion = suggestSalutation(form.name)
  /** Un paciente nuevo sigue la sugerencia del nombre mientras no se toque; el que ya vino, lo suyo. */
  const salutation = (form.salutation ?? (existing ? existing.patient.salutation : suggestion)) || undefined

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    if (saving) return
    setSaving(true)
    const r = await saveAndStartConsultation(
      store,
      { ...form, salutation },
      existing?.patient,
      new Date(),
      profileId,
      active?.templates[0],
    )
    setSaving(false)
    if (!r.ok) return setErrors(r.errors)
    discard()
    onStarted(r.consultation.id, r.patient.id)
  }
  // Solo "Cancelar" bota lo escrito; la flecha de volver lo deja ahí.
  const cancel = () => {
    discard()
    onCancel()
  }

  /** Al salir del campo, un RUN válido queda con puntos y guion. */
  function tidyRun() {
    const r = checkRun(form.run)
    if (r.valid && r.formatted !== form.run) setForm((f) => ({ ...f, run: r.formatted }))
  }

  function onRunKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (found?.kind === 'nuevo' || existing) nameRef.current?.focus()
  }

  const runHint = (() => {
    if (errors.run) return { text: errors.run, tone: 'error' }
    switch (found?.kind) {
      case 'nuevo':
        return { text: 'RUN válido. Paciente nuevo: completa sus datos.', tone: 'ok' }
      case 'existe':
        return { text: 'RUN válido. Ya está registrado.', tone: 'ok' }
      case 'invalido':
        return found.expectedDv && digitsOnly(form.run).length >= 8
          ? { text: `El dígito verificador debería ser ${found.expectedDv}. Revisa el RUN.`, tone: 'error' }
          : { text: 'Escribe el RUN completo, con dígito verificador.', tone: '' }
      default:
        return { text: 'Con dígito verificador, con o sin puntos.', tone: '' }
    }
  })()
  const err = (k: keyof FieldErrors) =>
    errors[k] && <span className="field__hint field__hint--error">{errors[k]}</span>

  return (
    <>
      <ScreenHeader
        title="Datos del paciente"
        sub={`Nueva consulta · ${formatDate(today.toISOString())}`}
        onBack={onCancel}
        tools={
          <ol className="steps" aria-label="Pasos de la consulta">
            <li className="step">
              <span className="step__btn" aria-current="step">
                Paciente
              </span>
            </li>
            {LATER_STEPS.map((s) => (
              <li key={s} className="step">
                {s}
              </li>
            ))}
          </ol>
        }
      />
      <form
        ref={formRef}
        className="content content--fill"
        onSubmit={submit}
        noValidate
        aria-label="Datos del paciente"
      >
        <section className="card new-visit">
          {existing?.open && (
            <div className="notice notice--warn" role="status">
              <p>
                <strong>Este paciente tiene una consulta sin terminar</strong> (
                {formatDate(existing.open.createdAt)}, {formatTime(existing.open.createdAt)}).
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    discard()
                    onContinue(existing.open!.id, existing.patient.id)
                  }}
                >
                  Seguir esa consulta
                </button>
                <span className="small">
                  o usa “Siguiente” para empezar una nueva; la otra queda en “Sin terminar” en Inicio.
                </span>
              </div>
            </div>
          )}
          {existing && !existing.open && (
            <p className="notice" role="status">
              <strong>Este paciente ya vino antes.</strong>{' '}
              {existing.last && (
                <>
                  Última consulta: {existing.last.kind}, {formatDate(existing.last.date)}
                  {isUnsent(existing.last) ? (
                    <>
                      . <StageLabel consultation={existing.last} step={4} />.{' '}
                    </>
                  ) : (
                    ` (${existing.last.imported ? 'importada' : 'enviada'}). `
                  )}
                </>
              )}
              Sus datos ya están puestos: revisa que el correo siga siendo el mismo.
            </p>
          )}

          <div className="form-grid">
            <div className="field new-visit__run">
              <label htmlFor="nv-run">RUN</label>
              <input
                id="nv-run"
                className="num"
                value={form.run}
                onChange={set('run')}
                onKeyDown={onRunKey}
                onBlur={tidyRun}
                placeholder="12.345.678-5"
                maxLength={12}
                autoComplete="off"
                autoFocus
                aria-invalid={!!errors.run}
                aria-describedby="nv-run-hint"
              />
              <span
                id="nv-run-hint"
                className={`field__hint ${runHint.tone ? `field__hint--${runHint.tone}` : ''}`}
              >
                {runHint.text}
              </span>
            </div>
            <div className="field">
              <label htmlFor="nv-name">Nombre completo</label>
              {/* El saludo va al lado: se sugiere mientras se escribe el nombre (#131). */}
              <div className="name-with-salutation">
                <input
                  id="nv-name"
                  ref={nameRef}
                  value={form.name}
                  onChange={set('name')}
                  placeholder="Nombre y apellidos"
                  maxLength={LIMITS.name}
                  aria-invalid={!!errors.name}
                />
                <SalutationButtons
                  value={salutation}
                  onChange={(v) => setForm((f) => ({ ...f, salutation: v ?? '' }))}
                />
              </div>
              {err('name')}
              {!errors.name && form.name.trim() && (
                <SalutationHint value={salutation} suggestion={suggestion} />
              )}
            </div>
            <div className="field">
              <label htmlFor="nv-email">Correo (para enviar el informe)</label>
              <input
                id="nv-email"
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="paciente@correo.cl"
                maxLength={LIMITS.email}
                aria-invalid={!!errors.email}
              />
              {err('email')}
              {!errors.email && (existing || found?.kind === 'nuevo') && !form.email?.trim() && (
                <span className="field__hint field__hint--warn">
                  Sin correo no se puede enviar el informe. También puedes ponerlo al enviarlo.
                </span>
              )}
            </div>
            <fieldset className="field fieldset">
              <legend>Fecha de nacimiento</legend>
              <div className="inline-inputs">
                <input
                  aria-label="Día"
                  placeholder="Día"
                  inputMode="numeric"
                  maxLength={2}
                  value={form.birth?.day ?? ''}
                  onChange={setBirth('day', digitsOnly)}
                  className="input--day"
                  aria-invalid={!!errors.birth}
                />
                <select aria-label="Mes" value={form.birth?.month ?? ''} onChange={setBirth('month')}>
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
                  value={form.birth?.year ?? ''}
                  onChange={setBirth('year', digitsOnly)}
                  className="input--year"
                />
              </div>
              {err('birth')}
            </fieldset>
            <div className="field">
              <label htmlFor="nv-insurance">Previsión</label>
              <div className="inline-inputs">
                <select
                  id="nv-insurance"
                  value={form.insurance ?? ''}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, insurance: (e.target.value || undefined) as Insurance }))
                  }
                >
                  <option value="">Sin indicar</option>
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
                    aria-invalid={!!errors.insuranceOther}
                  />
                )}
              </div>
              {err('insuranceOther')}
            </div>
          </div>
          {err('phoneNumber')}
          <p className="muted small new-visit__foot">
            {existing
              ? `RUN ${formatRun(existing.patient.runBody)}. El teléfono y el resto se cambian en su ficha.`
              : 'El teléfono y el resto de los datos se completan después en la ficha.'}
          </p>
        </section>

        <nav className="step-nav" aria-label="Avanzar en la consulta">
          <button type="button" className="btn btn--secondary" onClick={cancel}>
            Cancelar
          </button>
          <span className="muted step-nav__hint">
            <span className="truncate">Datos del paciente; después vienen las fotos</span>
          </span>
          {/* Con una consulta sin terminar, lo recomendado es seguirla: ese es el botón de color. */}
          <button
            type="submit"
            className={existing?.open ? 'btn btn--secondary step-nav__next' : 'btn step-nav__next'}
            disabled={saving}
          >
            Siguiente: Fotos ›
          </button>
        </nav>
      </form>
    </>
  )
}
