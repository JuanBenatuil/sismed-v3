import { useEffect, useState, type FormEvent } from 'react'
import { composeContact, LETTERHEAD_LIMITS, type Letterhead } from '../../domain/letterhead'
import {
  addDesigns,
  BASIC_DESIGN,
  DESIGN_LIMITS,
  parseDesignFile,
  type PdfDesign,
} from '../../domain/pdfDesign'
import { PROFILE_LIMITS, SIGNATURE_MAX_CHARS, type Profile } from '../../domain/profile'
import { TEMPLATE_LIMITS, type ReportTemplate } from '../../domain/reportTemplate'
import { useBackup, useBackupState } from '../backup'
import { DesignEditor } from '../components/DesignEditor'
import { ReportEditor } from '../components/ReportEditor'
import { ScreenHeader } from '../components/ScreenHeader'
import { imageToDataUrl } from '../images'
import { useProfiles } from '../profiles'
import { loadTextSize, loadTheme, saveTextSize, saveTheme, type TextSize, type Theme } from '../appTheme'

type Field = {
  key: Exclude<keyof Letterhead, 'contact'>
  label: string
  placeholder: string
  type?: string
}

const DOCTOR_FIELDS: Field[] = [
  { key: 'name', label: 'Nombre en el informe', placeholder: 'Dra. Ana Pérez' },
  { key: 'specialty', label: 'Especialidad', placeholder: 'Otorrinolaringología' },
]

const CONTACT_FIELDS: Field[] = [
  { key: 'address', label: 'Dirección', placeholder: 'Av. Ejemplo 123, Santiago' },
  { key: 'phone', label: 'Teléfono', placeholder: '+56 9 1234 5678', type: 'tel' },
  { key: 'email', label: 'Correo', placeholder: 'consulta@ejemplo.cl', type: 'email' },
]

export function AjustesScreen({ onImport }: { onImport?: () => void }) {
  const { active, update } = useProfiles()
  // Diseño del PDF que se está creando o editando (#57); mientras, ocupa toda la pantalla.
  const [editing, setEditing] = useState<PdfDesign>()

  if (active && editing) {
    return (
      <>
        <ScreenHeader title="Diseño del PDF" onBack={() => setEditing(undefined)} />
        <div className="content content--fill">
          <DesignEditor
            initial={editing}
            letterhead={active.letterhead}
            signature={active.signature}
            onCancel={() => setEditing(undefined)}
            onSave={(d) => {
              const others = (active.designs ?? []).filter((x) => x.id !== d.id)
              const at = (active.designs ?? []).findIndex((x) => x.id === d.id)
              const designs = at < 0 ? [...others, d] : [...others.slice(0, at), d, ...others.slice(at)]
              update(active.id, { designs, designId: d.id })
              setEditing(undefined)
            }}
          />
        </div>
      </>
    )
  }

  return (
    <>
      <ScreenHeader title="Ajustes" />
      <div className="content content--fill">
        <div className="settings">
          <div className="settings__col stack">
            {active && <ProfileForm key={active.id + active.updatedAt} profile={active} />}
            <AppearanceCard />
            <AccountCard />
            {active && <DesignCard profile={active} onEdit={setEditing} />}
            {active && onImport && (
              <section className="card form-card empty">
                <h2 className="card__title">Informes antiguos</h2>
                <p className="muted" style={{ margin: 0 }}>
                  Trae los informes en PDF que tienes en una carpeta del computador.
                </p>
                <button type="button" className="btn btn--secondary" onClick={onImport}>
                  Importar historial
                </button>
              </section>
            )}
          </div>
          {active && <TemplatesCard key={active.id} profile={active} />}
        </div>
      </div>
    </>
  )
}

function ProfileForm({ profile }: { profile: Profile }) {
  const { update } = useProfiles()
  const [name, setName] = useState(profile.name)
  const [letterhead, setLetterhead] = useState(profile.letterhead)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Escribe el nombre del perfil.')
    update(profile.id, {
      name,
      letterhead: { ...letterhead, contact: composeContact(letterhead) },
    })
    setSaved(true)
  }

  const field = (f: Field) => (
    <div className="field" key={f.key}>
      <label htmlFor={`lh-${f.key}`}>{f.label}</label>
      <input
        id={`lh-${f.key}`}
        type={f.type}
        value={letterhead[f.key]}
        placeholder={f.placeholder}
        maxLength={LETTERHEAD_LIMITS[f.key]}
        onChange={(e) => {
          setLetterhead({ ...letterhead, [f.key]: e.target.value })
          setSaved(false)
        }}
      />
    </div>
  )

  return (
    <form className="card form-card" onSubmit={submit} noValidate>
      <h2 className="card__title truncate" title={profile.name}>
        Perfil de {profile.name}
      </h2>
      <p className="muted small" style={{ margin: 0 }}>
        Tu nombre va en la ficha y en la firma del PDF.
      </p>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="pf-name">Nombre del perfil</label>
          <input
            id="pf-name"
            value={name}
            maxLength={PROFILE_LIMITS.name}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setName(e.target.value)
              setSaved(false)
              setError('')
            }}
          />
          {error && <span className="field__hint field__hint--error">{error}</span>}
        </div>
        {DOCTOR_FIELDS.map(field)}
      </div>
      <fieldset className="contact-fields">
        <legend>Dirección, teléfono y correo</legend>
        <p className="muted small">Se ven en el documento: van al pie de cada página del PDF.</p>
        <div className="form-grid">{CONTACT_FIELDS.map(field)}</div>
      </fieldset>
      <SignatureField profile={profile} />
      <div className="actions">
        <button type="submit" className="btn">
          Guardar perfil
        </button>
        {saved && (
          <span className="field__hint field__hint--ok" role="status" style={{ alignSelf: 'center' }}>
            Guardado
          </span>
        )}
      </div>
    </form>
  )
}

const THEMES: [Theme, string][] = [
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
  ['auto', 'Automático'],
]
const TEXT_SIZES: [TextSize, string][] = [
  ['normal', 'Normal'],
  ['large', 'Grande'],
  ['xlarge', 'Muy grande'],
]

/** Tema y tamaño de letra, guardados en este computador. El PDF no cambia. */
function AppearanceCard() {
  const [theme, setTheme] = useState(loadTheme)
  const [size, setSize] = useState(loadTextSize)
  return (
    <section className="card form-card">
      <h2 className="card__title">Apariencia</h2>
      <Options
        legend="Tema"
        name="theme"
        options={THEMES}
        value={theme}
        onChange={(v) => {
          saveTheme(v)
          setTheme(v)
        }}
      />
      <Options
        legend="Tamaño de letra"
        name="text-size"
        options={TEXT_SIZES}
        value={size}
        onChange={(v) => {
          saveTextSize(v)
          setSize(v)
        }}
      />
      <p className="muted small" style={{ margin: 0 }}>
        Solo cambia la app en este computador. El PDF se ve siempre igual.
      </p>
    </section>
  )
}

function Options<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string
  name: string
  options: [T, string][]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <fieldset className="options">
      <legend>{legend}</legend>
      <div className="options__row">
        {options.map(([v, label]) => (
          <label key={v}>
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Firma escaneada del médico (#58): se guarda al subirla y va sobre la línea de firma del PDF. */
function SignatureField({ profile }: { profile: Profile }) {
  const { update } = useProfiles()
  const [error, setError] = useState('')
  const upload = async (file: File) => {
    try {
      update(profile.id, {
        signature: await imageToDataUrl(file, { w: 600, h: 240 }, SIGNATURE_MAX_CHARS),
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la imagen.')
    }
  }
  return (
    <div className="field">
      <span className="field__label">Firma</span>
      <div className="image-row">
        {profile.signature ? (
          <img className="image-row__img" src={profile.signature} alt="Firma actual" />
        ) : (
          <span className="muted small">Foto o escaneo de tu firma o timbre (PNG o JPG).</span>
        )}
        <label className="btn btn--secondary">
          {profile.signature ? 'Cambiar firma' : 'Subir firma'}
          <input
            type="file"
            accept="image/png,image/jpeg"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              setError('')
              if (file) void upload(file)
            }}
          />
        </label>
        {profile.signature && (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => update(profile.id, { signature: null })}
          >
            Quitar firma
          </button>
        )}
      </div>
      {error && (
        <span className="field__hint field__hint--error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

/** Descarga un diseño como archivo, para llevarlo a otra cuenta con "Importar diseño". */
function exportDesign(d: PdfDesign) {
  const blob = new Blob([JSON.stringify({ designs: [d] }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `diseno-${d.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'pdf'}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Diseños del PDF: el básico de la app y los del perfil, importados o creados aquí (#56, #57). */
function DesignCard({ profile, onEdit }: { profile: Profile; onEdit: (d: PdfDesign) => void }) {
  const { update } = useProfiles()
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  const [confirmRemove, setConfirmRemove] = useState(false)
  const designs = [BASIC_DESIGN, ...(profile.designs ?? [])]
  const full = (profile.designs?.length ?? 0) >= DESIGN_LIMITS.perProfile
  const current = designs.find((d) => d.id === profile.designId) ?? BASIC_DESIGN

  const importFile = async (file: File) => {
    try {
      if (file.size > 3_000_000) throw new Error('El archivo es demasiado grande.')
      const incoming = parseDesignFile(await file.text())
      update(profile.id, {
        designs: addDesigns(profile.designs ?? [], incoming),
        designId: incoming[0].id,
      })
      setMessage({
        text: incoming.length === 1 ? 'Diseño importado.' : `${incoming.length} diseños importados.`,
      })
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'No se pudo importar.', error: true })
    }
  }

  return (
    <div className="card form-card">
      <h2 className="card__title">Diseño del PDF</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Logo, colores, encabezado y rótulos del informe. Quedan guardados en este perfil.
      </p>
      <div className="design-row">
        <div className="field">
          <label htmlFor="pdf-design">Diseño</label>
          <select
            id="pdf-design"
            value={current.id}
            onChange={(e) => {
              update(profile.id, { designId: e.target.value })
              setConfirmRemove(false)
            }}
          >
            {designs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="actions">
        {current.id === BASIC_DESIGN.id ? (
          <button
            type="button"
            className="btn btn--secondary"
            disabled={full}
            onClick={() => onEdit({ ...BASIC_DESIGN, id: crypto.randomUUID(), name: '' })}
          >
            Crear diseño
          </button>
        ) : (
          <>
            <button type="button" className="btn btn--secondary" onClick={() => onEdit(current)}>
              Editar
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={full}
              onClick={() => onEdit({ ...current, id: crypto.randomUUID(), name: '' })}
            >
              Duplicar
            </button>
          </>
        )}
        <label className="btn btn--secondary">
          Importar
          <input
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void importFile(file)
            }}
          />
        </label>
        {current.id !== BASIC_DESIGN.id && (
          <>
            <button type="button" className="btn btn--secondary" onClick={() => exportDesign(current)}>
              Exportar
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                if (!confirmRemove) return setConfirmRemove(true)
                update(profile.id, {
                  designs: (profile.designs ?? []).filter((d) => d.id !== current.id),
                  designId: BASIC_DESIGN.id,
                })
                setConfirmRemove(false)
                setMessage({ text: `Se quitó "${current.name}".` })
              }}
            >
              {confirmRemove ? 'Confirmar: quitar' : 'Quitar'}
            </button>
          </>
        )}
      </div>
      {message && (
        <span
          className={`field__hint ${message.error ? 'field__hint--error' : 'field__hint--ok'}`}
          role="status"
        >
          {message.text}
        </span>
      )}
    </div>
  )
}

export function AccountCard({ intro }: { intro?: string }) {
  const backup = useBackup()
  const state = useBackupState()
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // El script de Google se carga al abrir Ajustes: conectar debe pasar dentro del clic.
  useEffect(() => {
    if (!backup || !state.online) return
    let alive = true
    backup
      .prepareAuth()
      .then(() => alive && setReady(true))
      .catch(() => alive && setReady(false))
    return () => {
      alive = false
    }
  }, [backup, state.online])

  const act = (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    fn()
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo conectar con Google.'))
      .finally(() => setBusy(false))
  }

  if (!backup) return null

  if (!state.email) {
    return (
      <section className="card form-card empty">
        <h2 className="card__title">Cuenta y respaldo</h2>
        <p className="muted" style={{ margin: 0 }}>
          {intro ??
            'Sin nube conectada: todo se guarda solo en este equipo. Al conectar la cuenta Google, cada consulta, sus fotos y el PDF se copian solos a una carpeta SisMed en su Drive, y los perfiles quedan iguales en todos los equipos.'}
        </p>
        {!state.online && <p className="status status--warn">Necesitas internet para conectar.</p>}
        <button
          type="button"
          className="btn"
          data-no-renew
          disabled={!state.online || !ready || busy}
          onClick={() => act(() => backup.connect())}
        >
          {busy ? 'Conectando…' : 'Conectar Google Drive'}
        </button>
        {error && (
          <p className="field__hint field__hint--error" role="alert">
            {error}
          </p>
        )}
      </section>
    )
  }

  return (
    <section className="card form-card empty">
      <h2 className="card__title">Cuenta y respaldo</h2>
      <p className="truncate" style={{ margin: 0, maxWidth: '100%' }} title={state.email}>
        Conectado a {state.email}
      </p>
      <p className="muted" style={{ margin: 0 }} role="status">
        {describe(state)}
      </p>
      {state.notice && (
        <div className="stack" style={{ gap: 'var(--space-2)' }}>
          <p className="status status--warn" role="alert" style={{ margin: 0 }}>
            {state.notice}
          </p>
          <button
            type="button"
            className="link"
            onClick={() => backup.dismissNotice()}
            style={{ alignSelf: 'flex-start' }}
          >
            Entendido
          </button>
        </div>
      )}
      <div className="actions">
        {state.pending > 0 && (
          <button
            type="button"
            className="btn"
            data-no-renew
            disabled={!state.online || !ready || busy || state.phase === 'uploading'}
            onClick={() => act(() => backup.uploadNow())}
          >
            Subir ahora
          </button>
        )}
        <button
          type="button"
          className="btn btn--secondary"
          data-no-renew
          onClick={() => backup.disconnect()}
        >
          Desconectar este equipo
        </button>
      </div>
      {error && (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

function describe(s: ReturnType<typeof useBackupState>) {
  const n = s.pending === 1 ? '1 cambio' : `${s.pending} cambios`
  if (!s.online) return s.pending ? `Sin internet: ${n} por subir al volver.` : 'Sin internet.'
  if (s.phase === 'uploading' && s.pending) return 'Subiendo a Drive…'
  if (s.phase === 'error') return `No se pudo subir todo (${s.error ?? 'error de Drive'}). Se reintenta solo.`
  if (s.pending) return `${n} por subir. Se sube al usar la app o con "Subir ahora".`
  return 'Copia en Drive al día.'
}

/** Plantillas del informe del perfil activo (#35). El nombre es el examen de la consulta. */
function TemplatesCard({ profile }: { profile: Profile }) {
  const { update } = useProfiles()
  const [list, setList] = useState<ReportTemplate[]>(profile.templates)
  const [selected, setSelected] = useState(profile.templates[0]?.id)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const current = list.find((t) => t.id === selected) ?? list[0]

  const edit = (changes: Partial<ReportTemplate>) => {
    setList(list.map((t) => (t.id === current.id ? { ...t, ...changes } : t)))
    setSaved(false)
    setError('')
  }
  const save = (next = list) => {
    if (next.some((t) => !t.name.trim())) return setError('Cada plantilla necesita el nombre del examen.')
    update(profile.id, { templates: next })
    setSaved(true)
  }
  const add = () => {
    const t = { id: crypto.randomUUID(), name: 'Examen nuevo', text: '' }
    setList([...list, t])
    setSelected(t.id)
    setSaved(false)
  }
  const remove = () => {
    if (!confirmDelete) return setConfirmDelete(true)
    const next = list.filter((t) => t.id !== current.id)
    setList(next)
    setSelected(next[0]?.id)
    setConfirmDelete(false)
    save(next)
  }

  return (
    <section className="card stack settings__templates">
      <h2 className="card__title">Plantillas de informe</h2>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="tpl-pick">Plantilla</label>
          <select
            id="tpl-pick"
            value={current.id}
            onChange={(e) => {
              setSelected(e.target.value)
              setConfirmDelete(false)
            }}
          >
            {list.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name || 'Sin nombre'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tpl-name">Nombre del examen</label>
          <input
            id="tpl-name"
            value={current.name}
            maxLength={TEMPLATE_LIMITS.name}
            aria-invalid={error && !current.name.trim() ? true : undefined}
            onChange={(e) => edit({ name: e.target.value })}
          />
        </div>
      </div>
      <div className="field settings__text">
        <span className="field__label" id="tpl-text-label">
          Texto de la plantilla
        </span>
        <div className="rich-box">
          <ReportEditor
            key={current.id}
            id="tpl-text"
            label="Texto de la plantilla"
            value={current.text}
            maxChars={TEMPLATE_LIMITS.chars}
            onChange={(text) => edit({ text })}
            minimal
          />
        </div>
      </div>
      {error && (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={() => save()}>
          Guardar plantillas
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          disabled={list.length >= TEMPLATE_LIMITS.count}
          onClick={add}
        >
          Agregar plantilla
        </button>
        <button type="button" className="btn btn--secondary" disabled={list.length <= 1} onClick={remove}>
          {confirmDelete ? 'Confirmar: eliminar' : 'Eliminar plantilla'}
        </button>
        {saved && (
          <span className="field__hint field__hint--ok" role="status" style={{ alignSelf: 'center' }}>
            Guardado
          </span>
        )}
      </div>
    </section>
  )
}
