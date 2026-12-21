import { useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { registerPatient, type FieldErrors } from '../../application/patients'
import { matchQuickQuery, quickTarget, todaysConsultations } from '../../application/quickStart'
import { MONTHS, type BirthParts } from '../../domain/birthDate'
import { STATUS_LABEL } from '../../domain/consultation'
import { ageOn, INSURANCES, LIMITS, type Insurance, type Patient } from '../../domain/patient'
import { formatRun } from '../../domain/run'
import { Icon } from '../components/Icon'
import { ScreenHeader } from '../components/ScreenHeader'
import { formatDate } from '../format'
import { useProfiles } from '../profiles'
import { useLoad, useStorage } from '../storage'

const digitsOnly = (v: string) => v.replace(/\D/g, '')
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })

/**
 * Inicio (#64): escribir el RUN y empezar la consulta. Si el paciente existe, Enter lleva a Fotos;
 * si el RUN es nuevo, el alta rápida está en la misma pantalla.
 */
export function InicioScreen({
  onStart,
  onOpenConsultation,
}: {
  /** Abre la consulta en curso del paciente o crea una, y va a Fotos. */
  onStart: (patientId: string) => void
  onOpenConsultation: (consultationId: string, patientId: string) => void
}) {
  const profileId = useProfiles().active?.id
  const [query, setQuery] = useState('')
  /** Nombre escrito que no está en la lista y que la médica quiere registrar (#69). */
  const [newName, setNewName] = useState<string>()
  const [today] = useState(() => new Date())
  const queryRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const runRef = useRef<HTMLInputElement>(null)
  const typedName = query.trim()
  const registerByName = (name: string) => {
    setNewName(name)
    setTimeout(() => runRef.current?.focus())
  }

  const patients = useLoad((s) => s.listPatients(profileId), profileId ?? '')
  const todays = useLoad((s) => todaysConsultations(s, profileId, today), profileId ?? '')
  const match = matchQuickQuery(query, patients ?? [])
  const target = quickTarget(match)
  const inProgress = useLoad(
    (s) =>
      target
        ? s.listConsultations(target.id).then((l) => l.some((c) => c.status === 'borrador'))
        : Promise.resolve(false),
    target?.id ?? '',
  )

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') setQuery('')
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (target) onStart(target.id)
    else if (match.kind === 'nuevo') nameRef.current?.focus()
    else if (match.kind === 'sinResultados') registerByName(typedName)
  }

  const hint = (() => {
    switch (match.kind) {
      case 'recientes':
        return { text: 'Escribe el RUN y presiona Enter.', tone: '' }
      case 'encontrado':
        return {
          text: inProgress
            ? 'Tiene una consulta en curso. Presiona Enter para seguirla.'
            : 'Presiona Enter para empezar las fotos.',
          tone: 'ok',
        }
      case 'lista':
        return target
          ? { text: 'Presiona Enter para empezar con este paciente.', tone: 'ok' }
          : { text: 'Sigue escribiendo o haz clic en el paciente.', tone: '' }
      case 'nuevo':
        return { text: 'No está registrado. Presiona Enter y escribe sus datos.', tone: 'ok' }
      case 'invalido':
        return {
          text: `El dígito verificador debería ser ${match.expectedDv}. Revisa el RUN.`,
          tone: 'error',
        }
      case 'incompleto':
        return { text: 'Escribe el RUN completo, con dígito verificador.', tone: '' }
      case 'sinResultados':
        return { text: 'No está registrado. Presiona Enter y escribe su RUN.', tone: 'ok' }
    }
  })()

  return (
    <>
      <ScreenHeader title="Inicio" />
      <div className="content content--fill">
        <div className="split split--fill">
          <section className="card quick split__main">
            <label htmlFor="quick-q" className="card__title">
              Nueva consulta
            </label>
            <div className="quick__box">
              <Icon name="search" size={20} />
              <input
                id="quick-q"
                ref={queryRef}
                className="num"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setNewName(undefined)
                }}
                onKeyDown={onKey}
                placeholder="RUN o nombre del paciente"
                maxLength={LIMITS.name}
                autoComplete="off"
                autoFocus
                aria-describedby="quick-hint"
              />
              {query && (
                <button
                  type="button"
                  className="backup__link"
                  onClick={() => {
                    setQuery('')
                    setNewName(undefined)
                    queryRef.current?.focus()
                  }}
                >
                  Borrar
                </button>
              )}
            </div>
            <p id="quick-hint" className={`field__hint ${hint.tone ? `field__hint--${hint.tone}` : ''}`}>
              {hint.text}
            </p>

            <div className="quick__results">
              {match.patients.length > 0 && !newName && (
                <PatientRows
                  patients={match.patients}
                  highlight={target?.id}
                  today={today}
                  onPick={(p) => onStart(p.id)}
                />
              )}
              {match.kind === 'lista' && !newName && (
                <p className="muted small quick__other">
                  ¿No es ninguno?{' '}
                  <button type="button" className="link" onClick={() => registerByName(typedName)}>
                    Registrar a “<span className="truncate">{typedName.slice(0, 40)}</span>” como paciente
                    nuevo
                  </button>
                </p>
              )}
              {match.kind === 'nuevo' && (
                <QuickRegister
                  key={match.run.formatted}
                  run={match.run.formatted}
                  nameRef={nameRef}
                  onSaved={onStart}
                />
              )}
              {(newName !== undefined || match.kind === 'sinResultados') && (
                <QuickRegister
                  key={`nombre:${newName ?? typedName}`}
                  initialName={newName ?? typedName}
                  nameRef={nameRef}
                  runRef={runRef}
                  onSaved={onStart}
                />
              )}
              {match.kind === 'recientes' && patients?.length === 0 && (
                <p className="muted quick__empty">
                  Todavía no hay pacientes. Escribe el RUN del primero para registrarlo.
                </p>
              )}
            </div>
          </section>

          <section className="card quick-today split__side">
            <div className="card__head">
              <h2 className="card__title">Hoy</h2>
              <span className="muted small num">
                {todays?.length ?? 0} {todays?.length === 1 ? 'consulta' : 'consultas'}
              </span>
            </div>
            {todays && todays.length === 0 && <p className="muted small">Aún no hay consultas hoy.</p>}
            <div className="quick-today__list">
              {todays?.map(({ consultation: c, patient: p }) => (
                <button
                  key={c.id}
                  type="button"
                  className="quick-today__row"
                  onClick={() => onOpenConsultation(c.id, p.id)}
                >
                  <span className="num muted small">{time(c.createdAt)}</span>
                  <span className="truncate" title={p.name}>
                    {p.name}
                  </span>
                  <span className={c.status === 'borrador' ? 'status status--warn' : 'status'}>
                    {STATUS_LABEL[c.status]}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  )
}

function PatientRows(props: {
  patients: Patient[]
  highlight?: string
  today: Date
  onPick: (p: Patient) => void
}) {
  return (
    <div role="list" aria-label="Pacientes">
      <div className="ptable__row ptable__cols quick__cols" aria-hidden="true">
        <span>Nombre</span>
        <span>RUN</span>
        <span>Edad</span>
        <span>Actualizado</span>
      </div>
      {props.patients.map((p) => (
        <button
          key={p.id}
          role="listitem"
          type="button"
          className="ptable__row quick__cols"
          aria-current={p.id === props.highlight ? 'true' : undefined}
          onClick={() => props.onPick(p)}
        >
          <span className="ptable__name truncate" title={p.name}>
            {p.name}
          </span>
          <span className="num">{formatRun(p.runBody)}</span>
          <span className="num">{p.birthDate ? `${ageOn(p.birthDate, props.today)} años` : '—'}</span>
          <span className="num muted">{formatDate(p.updatedAt)}</span>
        </button>
      ))}
    </div>
  )
}

function QuickRegister(props: {
  /** RUN ya validado (se escribió en el campo de Inicio). Si no viene, se pide aquí. */
  run?: string
  /** Nombre ya escrito en el campo de Inicio (#69). */
  initialName?: string
  nameRef: RefObject<HTMLInputElement | null>
  runRef?: RefObject<HTMLInputElement | null>
  onSaved: (patientId: string) => void
}) {
  const store = useStorage()
  const profileId = useProfiles().active?.id
  const [run, setRun] = useState(props.run ?? '')
  const [name, setName] = useState(props.initialName ?? '')
  const [email, setEmail] = useState('')
  const [birth, setBirth] = useState<BirthParts>({ day: '', month: '', year: '' })
  const [insurance, setInsurance] = useState<Insurance>()
  const [insuranceOther, setInsuranceOther] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [existingId, setExistingId] = useState<string>()

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    const r = await registerPatient(
      store,
      { run, name, email, birth, insurance, insuranceOther },
      new Date(),
      profileId,
    )
    setSaving(false)
    if (r.ok) props.onSaved(r.patient.id)
    else {
      setErrors(r.errors)
      setExistingId(r.existingId)
    }
  }
  const err = (k: keyof FieldErrors) =>
    errors[k] && <span className="field__hint field__hint--error">{errors[k]}</span>

  return (
    <form className="quick__new" onSubmit={submit} noValidate aria-label="Paciente nuevo">
      <div className="quick__new-head">
        <h2 className="card__title">Paciente nuevo</h2>
        {props.run && <span className="field__hint field__hint--ok num">RUN {props.run} válido</span>}
      </div>
      <div className="form-grid">
        {!props.run && (
          <div className="field">
            <label htmlFor="q-run">RUN</label>
            <input
              id="q-run"
              ref={props.runRef}
              className="num"
              value={run}
              onChange={(e) => setRun(e.target.value)}
              placeholder="12.345.678-5"
              maxLength={12}
              autoComplete="off"
              aria-invalid={!!errors.run}
            />
            {err('run')}
            {existingId && (
              <button type="button" className="link small" onClick={() => props.onSaved(existingId)}>
                Empezar la consulta con ese paciente
              </button>
            )}
          </div>
        )}
        <div className="field">
          <label htmlFor="q-name">Nombre completo</label>
          <input
            id="q-name"
            ref={props.nameRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre y apellidos"
            maxLength={LIMITS.name}
            aria-invalid={!!errors.name}
          />
          {err('name')}
        </div>
        <div className="field">
          <label htmlFor="q-email">Correo (para enviar el informe)</label>
          <input
            id="q-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="paciente@correo.cl"
            maxLength={LIMITS.email}
            aria-invalid={!!errors.email}
          />
          {err('email')}
        </div>
        <fieldset className="field fieldset">
          <legend>Fecha de nacimiento</legend>
          <div className="inline-inputs">
            <input
              aria-label="Día"
              placeholder="Día"
              inputMode="numeric"
              maxLength={2}
              value={birth.day}
              onChange={(e) => setBirth((b) => ({ ...b, day: digitsOnly(e.target.value) }))}
              className="input--day"
            />
            <select
              aria-label="Mes"
              value={birth.month}
              onChange={(e) => setBirth((b) => ({ ...b, month: e.target.value }))}
            >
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
              value={birth.year}
              onChange={(e) => setBirth((b) => ({ ...b, year: digitsOnly(e.target.value) }))}
              className="input--year"
            />
          </div>
          {err('birth')}
        </fieldset>
        <div className="field">
          <label htmlFor="q-insurance">Previsión</label>
          <div className="inline-inputs">
            <select
              id="q-insurance"
              value={insurance ?? ''}
              onChange={(e) => setInsurance((e.target.value || undefined) as Insurance)}
            >
              <option value="">Sin indicar</option>
              {INSURANCES.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
            {insurance === 'Otra' && (
              <input
                aria-label="¿Cuál previsión?"
                placeholder="¿Cuál?"
                value={insuranceOther}
                onChange={(e) => setInsuranceOther(e.target.value)}
                maxLength={LIMITS.insuranceOther}
              />
            )}
          </div>
          {err('insuranceOther')}
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="btn" disabled={saving}>
          Guardar y tomar fotos
        </button>
        <span className="muted small">El resto de los datos se completa después en la ficha.</span>
      </div>
    </form>
  )
}
