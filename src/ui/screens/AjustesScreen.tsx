import { ScreenHeader } from '../components/ScreenHeader'

export function AjustesScreen() {
  return (
    <>
      <ScreenHeader crumb="SisMed" title="Ajustes" />
      <div className="content">
        <section className="card empty">
          <h2 className="card__title">Cuenta y respaldo</h2>
          <p className="muted" style={{ margin: 0 }}>
            Sin nube conectada: todo se guarda solo en este equipo. Conectar Google Drive llega en un próximo
            bloque.
          </p>
        </section>
      </div>
    </>
  )
}
