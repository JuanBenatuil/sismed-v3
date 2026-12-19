import { useState } from 'react'
import { Icon, type IconName } from './components/Icon'
import { OfflineBanner } from './components/OfflineBanner'
import { SyncChip } from './components/SyncChip'
import { AjustesScreen } from './screens/AjustesScreen'
import { ConsultaScreen } from './screens/ConsultaScreen'
import { PacientesScreen } from './screens/PacientesScreen'
import { useOnline } from './useOnline'

type Section = 'pacientes' | 'consulta' | 'ajustes'

const sections: { id: Section; label: string; icon: IconName }[] = [
  { id: 'pacientes', label: 'Pacientes', icon: 'users' },
  { id: 'consulta', label: 'Consulta', icon: 'camera' },
  { id: 'ajustes', label: 'Ajustes', icon: 'settings' },
]

export function App() {
  const [section, setSection] = useState<Section>('pacientes')
  const online = useOnline()
  const current = sections.find((s) => s.id === section)!

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Navegación principal">
        <div className="sidebar__brand">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
          SisMed
        </div>
        <div className="sidebar__nav">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className="nav-item"
              aria-current={s.id === section ? 'page' : undefined}
              onClick={() => setSection(s.id)}
            >
              <Icon name={s.icon} />
              {s.label}
            </button>
          ))}
        </div>
      </nav>

      <main className="main">
        <header className="header">
          <div>
            <div className="header__crumb">SisMed</div>
            <h1 className="header__title">{current.label}</h1>
          </div>
          <SyncChip online={online} cloudConnected={false} />
        </header>
        {!online && <OfflineBanner />}
        <div className="content">
          {section === 'pacientes' && <PacientesScreen />}
          {section === 'consulta' && <ConsultaScreen />}
          {section === 'ajustes' && <AjustesScreen />}
        </div>
      </main>
    </div>
  )
}
