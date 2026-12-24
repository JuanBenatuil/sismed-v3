import { useCallback, useState } from 'react'
import { APP_VERSION, useAppUpdate } from './appUpdate'
import { assignPatientOwners } from '../application/patients'
import type { StoragePort } from '../ports/StoragePort'
import { BackupProvider, useBackup, type BackupController } from './backup'
import { BackupStatus } from './components/BackupStatus'
import { CloseGuard } from './components/CloseGuard'
import { Icon, type IconName } from './components/Icon'
import { draftKeys, loadDraft } from './drafts'
import { AjustesScreen } from './screens/AjustesScreen'
import { ConsultaScreen } from './screens/ConsultaScreen'
import { CorreoScreen } from './screens/CorreoScreen'
import { EnviadosScreen } from './screens/EnviadosScreen'
import { ImportarScreen } from './screens/ImportarScreen'
import { InicioScreen } from './screens/InicioScreen'
import { NuevaConsultaScreen } from './screens/NuevaConsultaScreen'
import { PacientesScreen } from './screens/PacientesScreen'
import { PapeleraScreen } from './screens/PapeleraScreen'
import { PatientFormScreen } from './screens/PatientFormScreen'
import { PatientScreen } from './screens/PatientScreen'
import { PlantillasScreen } from './screens/PlantillasScreen'
import { ProfilePicker } from './screens/ProfilePicker'
import { ProfilesProvider, useProfiles } from './profiles'
import { notifyDataChanged, StorageContext, useLoad } from './storage'
import { UnsavedProvider, useLeave } from './unsaved'

type Section = 'inicio' | 'pacientes' | 'enviados' | 'plantillas' | 'correo' | 'ajustes'

type View =
  | { s: 'inicio' }
  | { s: 'papelera' }
  | { s: 'pacientes' }
  | { s: 'nuevo'; run: string }
  | { s: 'paciente'; id: string }
  | { s: 'editar'; id: string }
  /** Datos del paciente antes de las fotos (#85). `from`: a dónde vuelve "Cancelar". */
  | { s: 'nueva'; run?: string; from?: View }
  /** `from`: pantalla a la que vuelve la flecha (Inicio, la ficha o Enviados). */
  | { s: 'consulta'; id: string; patientId: string; from: 'inicio' | 'paciente' | 'enviados' }
  | { s: 'enviados' }
  | { s: 'plantillas' }
  | { s: 'correo' }
  | { s: 'ajustes' }
  | { s: 'importar' }

const sections: { id: Section; label: string; icon: IconName }[] = [
  { id: 'inicio', label: 'Inicio', icon: 'home' },
  { id: 'pacientes', label: 'Pacientes', icon: 'users' },
  { id: 'enviados', label: 'Enviados', icon: 'send' },
  { id: 'plantillas', label: 'Plantillas', icon: 'file' },
  { id: 'correo', label: 'Correo', icon: 'mail' },
  { id: 'ajustes', label: 'Ajustes', icon: 'settings' },
]

// Una consulta pertenece a la sección desde donde se abrió; "Consulta" ya no está en el menú (#85).
function sectionOf(v: View): Section {
  if (v.s === 'inicio' || v.s === 'nueva' || v.s === 'papelera') return 'inicio'
  if (v.s === 'consulta') return v.from === 'paciente' ? 'pacientes' : v.from
  if (v.s === 'enviados' || v.s === 'plantillas' || v.s === 'correo') return v.s
  return v.s === 'ajustes' || v.s === 'importar' ? 'ajustes' : 'pacientes'
}

/** Desde la ficha, la consulta vuelve a la ficha; si no, a Inicio. */
const fromOf = (v: Extract<View, { s: 'nueva' }>) => (v.from?.s === 'paciente' ? 'paciente' : 'inicio')

/** A dónde vuelve la flecha de una consulta. */
const backFrom = (v: Extract<View, { s: 'consulta' }>): View =>
  v.from === 'paciente' ? { s: 'paciente', id: v.patientId } : { s: v.from }

/** Si lo buscado parece un RUN, se usa para prellenar el formulario de paciente nuevo. */
function runFromQuery(q: string) {
  return /^[\d.\s-]+[kK]?$/.test(q.trim()) ? q.trim() : ''
}

export function App({ store, backup = null }: { store: StoragePort; backup?: BackupController | null }) {
  return (
    <StorageContext.Provider value={store}>
      <BackupProvider value={backup}>
        <ProfilesProvider>
          <ProfileGate />
          <CloseGuard />
        </ProfilesProvider>
      </BackupProvider>
    </StorageContext.Provider>
  )
}

function ProfileGate() {
  const { active, profiles } = useProfiles()
  // Pacientes sin perfil (de antes de #55 o traídos de otro PC): se asignan apenas hay perfiles.
  // Se vuelve a mirar cada vez que llegan datos de la nube.
  useLoad(
    (s) => assignPatientOwners(s, profiles).then((n) => n > 0 && notifyDataChanged()),
    profiles.map((p) => p.id).join(),
  )
  if (!active) return <ProfilePicker />
  return (
    <UnsavedProvider key={active.id}>
      <Shell />
    </UnsavedProvider>
  )
}

function Shell() {
  const { active, choose } = useProfiles()
  // Siempre se abre en Inicio después de elegir perfil (#64).
  const [view, setView] = useState<View>({ s: 'inicio' })
  const section = sectionOf(view)
  const update = useAppUpdate()
  const backup = useBackup()
  const leave = useLeave()
  const newConsultation = useCallback(() => setView({ s: 'nueva' }), [])

  // Un formulario de paciente a medias queda ahí: el menú vuelve a él hasta "Cancelar".
  const open = (s: Section) => {
    if (s === 'inicio' && loadDraft(draftKeys.consultation(active?.id))) return setView({ s: 'nueva' })
    if (s === 'pacientes' && loadDraft(draftKeys.patient(active?.id))) return setView({ s: 'nuevo', run: '' })
    setView({ s } as View)
  }
  // Con cambios sin guardar se pregunta antes de salir; tocar la sección en la que ya se está no es salir.
  const go = (s: Section) => (view.s === s ? open(s) : leave(() => open(s)))

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Navegación principal">
        <div className="sidebar__brand">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
          SisMed
        </div>
        <div className="sidebar__profile">
          <span className="truncate" title={active?.name}>
            {active?.name}
          </span>
          <button type="button" className="backup__link" onClick={() => leave(() => choose(undefined))}>
            Cambiar
          </button>
        </div>
        <div className="sidebar__nav">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className="nav-item"
              aria-current={s.id === section ? 'page' : undefined}
              onClick={() => go(s.id)}
            >
              <Icon name={s.icon} />
              {s.label}
            </button>
          ))}
        </div>
        <BackupStatus onConnect={() => go('ajustes')} />
        {update && (
          <div className="sidebar__update" role="status">
            <span>Hay una versión nueva.</span>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                leave(() => {
                  backup?.letReload()
                  update()
                })
              }
            >
              Actualizar
            </button>
          </div>
        )}
        <div className="sidebar__version" title={`SisMed ${APP_VERSION}`}>
          {APP_VERSION}
        </div>
      </nav>

      <main className="main">
        {view.s === 'inicio' && (
          <InicioScreen
            onNew={newConsultation}
            onTrash={() => setView({ s: 'papelera' })}
            onOpenConsultation={(id, patientId) => setView({ s: 'consulta', id, patientId, from: 'inicio' })}
          />
        )}
        {view.s === 'nueva' && (
          <NuevaConsultaScreen
            key={view.run ?? ''}
            initialRun={view.run}
            onStarted={(id, patientId) => setView({ s: 'consulta', id, patientId, from: fromOf(view) })}
            onContinue={(id, patientId) => setView({ s: 'consulta', id, patientId, from: fromOf(view) })}
            onCancel={() => setView(view.from ?? { s: 'inicio' })}
          />
        )}
        {view.s === 'papelera' && <PapeleraScreen onBack={() => setView({ s: 'inicio' })} />}
        {view.s === 'pacientes' && (
          <PacientesScreen
            onOpen={(id) => setView({ s: 'paciente', id })}
            onNew={(q) => setView({ s: 'nuevo', run: runFromQuery(q) })}
          />
        )}
        {view.s === 'nuevo' && (
          <PatientFormScreen
            initialRun={view.run}
            onSaved={(id) => setView({ s: 'paciente', id })}
            onOpenExisting={(id) => setView({ s: 'paciente', id })}
            onCancel={() => setView({ s: 'pacientes' })}
          />
        )}
        {view.s === 'editar' && <EditPatient id={view.id} go={setView} />}
        {view.s === 'paciente' && (
          <PatientScreen
            id={view.id}
            onBack={() => setView({ s: 'pacientes' })}
            onEdit={() => setView({ s: 'editar', id: view.id })}
            onNewConsultation={(run) => setView({ s: 'nueva', run, from: view })}
            onOpenConsultation={(cid) =>
              setView({ s: 'consulta', id: cid, patientId: view.id, from: 'paciente' })
            }
          />
        )}
        {view.s === 'consulta' && (
          <ConsultaScreen
            key={view.id}
            consultationId={view.id}
            onNew={newConsultation}
            onBack={() => setView(backFrom(view))}
            onDiscarded={() => setView(backFrom(view))}
          />
        )}
        {view.s === 'enviados' && (
          <EnviadosScreen
            onOpenConsultation={(id, patientId) =>
              setView({ s: 'consulta', id, patientId, from: 'enviados' })
            }
          />
        )}
        {view.s === 'plantillas' && <PlantillasScreen />}
        {view.s === 'correo' && <CorreoScreen />}
        {view.s === 'ajustes' && <AjustesScreen onImport={() => leave(() => setView({ s: 'importar' }))} />}
        {view.s === 'importar' && (
          <ImportarScreen
            onBack={() => setView({ s: 'ajustes' })}
            onDone={() => setView({ s: 'pacientes' })}
          />
        )}
      </main>
    </div>
  )
}

function EditPatient({ id, go }: { id: string; go: (v: View) => void }) {
  const patient = useLoad((s) => s.getPatient(id), id)
  if (!patient) return null
  return (
    <PatientFormScreen
      patient={patient}
      onSaved={() => go({ s: 'paciente', id })}
      onOpenExisting={(other) => go({ s: 'paciente', id: other })}
      onCancel={() => go({ s: 'paciente', id })}
    />
  )
}
