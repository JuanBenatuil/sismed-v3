import { useCallback, useEffect, useRef } from 'react'

const GAP = 10
const PADDING = 12
/** Más chicas que esto cuesta compararlas: mejor desplazar la grilla. */
const MIN_WIDTH = 180

/** Columnas con que `count` fotos (4:3) se ven lo más grandes posible sin desplazar; undefined si no caben. */
export function photoColumns(count: number, width: number, height: number): number | undefined {
  for (let cols = 2; cols <= Math.max(2, count); cols++) {
    const w = (width - PADDING - GAP * (cols - 1)) / cols
    if (w < MIN_WIDTH) return undefined
    const rows = Math.ceil(count / cols)
    // 1 px de holgura: el alto viene redondeado.
    if (rows * w * 0.75 + GAP * (rows - 1) + PADDING <= height - 1) return cols
  }
  return undefined
}

/** En "Elegir fotos" las fotos crecen según cuántas haya y el espacio libre (docs/DISENO.md §9). */
export function usePhotoColumns(count: number) {
  const el = useRef<HTMLElement | null>(null)
  const observer = useRef<ResizeObserver>(undefined)
  const latest = useRef(count)
  const apply = useCallback(() => {
    const grid = el.current
    if (!grid) return
    // offsetWidth incluye la barra de desplazamiento: así el cálculo no cambia cuando ella aparece.
    const cols = photoColumns(latest.current, grid.offsetWidth, grid.offsetHeight)
    if (cols) grid.style.setProperty('--pick-columns', `repeat(${cols}, minmax(0, 1fr))`)
    else grid.style.removeProperty('--pick-columns')
  }, [])
  useEffect(() => {
    latest.current = count
    apply()
  }, [count, apply])
  return useCallback(
    (grid: HTMLElement | null) => {
      observer.current?.disconnect()
      el.current = grid
      if (!grid || typeof ResizeObserver === 'undefined') return
      observer.current = new ResizeObserver(apply)
      observer.current.observe(grid)
    },
    [apply],
  )
}
