/**
 * Estado del respaldo, siempre visible en la cabecera (docs/DISENO.md §3).
 * Por ahora no hay nube conectada: el adaptador de Drive llega en el MVP (#6, #9).
 */
export function SyncChip({ online, cloudConnected }: { online: boolean; cloudConnected: boolean }) {
  if (!online) {
    return (
      <span className="chip chip--warn" role="status">
        <span className="dot dot--offline" />
        Sin conexión
      </span>
    )
  }
  if (!cloudConnected) {
    return (
      <span className="chip chip--warn" role="status">
        <span className="dot dot--offline" />
        Sin copia en la nube
      </span>
    )
  }
  return (
    <span className="chip" role="status">
      <span className="dot" />
      Respaldado en Drive
    </span>
  )
}
