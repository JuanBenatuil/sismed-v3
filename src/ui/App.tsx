import { useState } from 'react'
import { openOrStartConsultation } from '../application/consultations'
import { assignPatientOwners } from '../application/patients'
import type { StoragePort } from '../ports/StoragePort'
import { BackupProvider, type BackupController } from './backup'
import { BackupStatus } from './components/BackupStatus'
import { Icon, type IconName } from './components/Icon'
import { AjustesScreen } from './screens/AjustesScreen'
import { ConsultaScreen } from './screens/ConsultaScreen'
import { ImportarScreen } from './screens/ImportarScreen'
import { InicioScreen } from './screens/InicioScreen'
import { PacientesScreen } from './screens/PacientesScreen'
import { PatientFormScreen } from './screens/PatientFormScreen'
import { PatientScreen } from './screens/PatientScreen'
import { ProfilePicker } from './screens/ProfilePicker'
import { ProfilesProvider, useProfiles } from './profiles'
import { notifyDataChanged, StorageContext, useLoad, useStorage } from './storage'

type Section = 'inicio' | 'pacientes' | 'consulta' | 'ajustes'

type View =
  | { s: 'inicio' }
  | { s: 'pacientes' }
  | { s: 'nuevo'; run: string }
  | { s: 'paciente'; id: string }
  | { s: 'editar'; id: string }
  | { s: 'consulta'; id?: string; patientId?: string }
  | { s: 'ajustes' }
  | { s: 'importar' }

const sections: { id: Section; label: string; icon: IconName }[] = [
  { id: 'inicio', label: 'Inicio', icon: 'home' },
  { id: 'pacientes', label: 'Pacientes', icon: 'users' },
  { id: 'consulta', label: 'Consulta', icon: 'camera' },
  { id: 'ajustes', label: 'Ajustes', icon: 'settings' },
]

function sectionOf(v: View): Section {
  if (v.s === 'inicio') return 'inicio'
  return v.s === 'consulta' ? 'consulta' : v.s === 'ajustes' || v.s === 'importar' ? 'ajustes' : 'pacientes'
}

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
  return active ? <Shell key={active.id} /> : <ProfilePicker />
}

function Shell() {
  const store = useStorage()
  const { active, choose } = useProfiles()
  // Siempre se abre en Inicio después de elegir perfil (#64).
  const [view, setView] = useState<View>({ s: 'inicio' })
  // "Consulta" en el menú vuelve a la última consulta abierta.
  const [lastConsultation, setLastConsultation] = useState<{ id: string; patientId: string }>()
  const openConsultation = (id: string, patientId: string) => {
    setLastConsultation({ id, patientId })
    setView({ s: 'consulta', id, patientId })
  }
  const section = sectionOf(view)
  const startConsultation = async (patientId: string) => {
    const c = await openOrStartConsultation(store, patientId, new Date(), active?.id, active?.templates[0])
    openConsultation(c.id, patientId)
  }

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
          <button type="button" className="backup__link" onClick={() => choose(undefined)}>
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
              onClick={() =>
                setView(s.id === 'consulta' ? { s: 'consulta', ...lastConsultation } : ({ s: s.id } as View))
              }
            >
              <Icon name={s.icon} />
              {s.label}
            </button>
          ))}
        </div>
        <BackupStatus onConnect={() => setView({ s: 'ajustes' })} />
      </nav>

      <main className="main">
        {view.s === 'inicio' && (
          <InicioScreen onStart={startConsultation} onOpenConsultation={openConsultation} />
        )}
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
            onNewConsultation={() => startConsultation(view.id)}
            onOpenConsultation={(cid) => openConsultation(cid, view.id)}
          />
        )}
        {view.s === 'consulta' && (
          <ConsultaScreen
            consultationId={view.id}
            onBack={view.patientId ? () => setView({ s: 'paciente', id: view.patientId! }) : undefined}
          />
        )}
        {view.s === 'ajustes' && <AjustesScreen onImport={() => setView({ s: 'importar' })} />}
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
