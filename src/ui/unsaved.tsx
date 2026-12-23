import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useModal } from './useModal'

/** Lo que una pantalla tiene sin guardar. */
interface Unsaved {
  /** false si no se pudo guardar (la pantalla muestra por qué): no se sale. */
  save: () => boolean
  discard: () => void
}
interface Guard {
  /** Hace `next`, o antes pregunta qué hacer con los cambios sin guardar. */
  leave: (next: () => void) => void
  watch: (unsaved: Unsaved) => () => void
}

const GuardContext = createContext<Guard>({ leave: (next) => next(), watch: () => () => {} })

/** Salir de una pantalla con cambios sin guardar pide decidir (#116). */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  // Una pantalla puede tener más de una tarjeta con cambios.
  const unsaved = useRef(new Set<Unsaved>())
  const [next, setNext] = useState<() => void>()
  const guard = useMemo<Guard>(
    () => ({
      leave: (go) => (unsaved.current.size ? setNext(() => go) : go()),
      watch: (u) => {
        const all = unsaved.current
        all.add(u)
        return () => void all.delete(u)
      },
    }),
    [],
  )
  const stay = useCallback(() => setNext(undefined), [])
  return (
    <GuardContext.Provider value={guard}>
      {children}
      {next && (
        <UnsavedDialog
          onStay={stay}
          onDiscard={() => {
            unsaved.current.forEach((u) => u.discard())
            stay()
            next()
          }}
          onSave={() => {
            const saved = [...unsaved.current].map((u) => u.save()).every(Boolean)
            stay()
            if (saved) next()
          }}
        />
      )}
    </GuardContext.Provider>
  )
}

export const useLeave = () => useContext(GuardContext).leave

/** Mientras `dirty`, salir de esta pantalla pregunta primero. */
export function useUnsaved(dirty: boolean, { save, discard }: Unsaved) {
  const { watch } = useContext(GuardContext)
  const latest = useRef({ save, discard })
  useEffect(() => {
    latest.current = { save, discard }
  })
  useEffect(() => {
    if (!dirty) return
    return watch({ save: () => latest.current.save(), discard: () => latest.current.discard() })
  }, [dirty, watch])
}

function UnsavedDialog({
  onStay,
  onDiscard,
  onSave,
}: {
  onStay: () => void
  onDiscard: () => void
  onSave: () => void
}) {
  const ref = useModal<HTMLDivElement>(onStay)
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onStay()}>
      <div
        ref={ref}
        className="dialog dialog--wide"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="unsaved-title"
      >
        <h2 id="unsaved-title" className="dialog__title">
          Hay cambios sin guardar
        </h2>
        <p className="muted">Los informes no usan estos cambios hasta que los guardes.</p>
        <div className="actions dialog__actions">
          <button type="button" className="btn btn--secondary" data-autofocus onClick={onStay}>
            Seguir editando
          </button>
          <button type="button" className="btn btn--secondary" onClick={onDiscard}>
            Descartar cambios
          </button>
          <button type="button" className="btn" onClick={onSave}>
            Guardar y salir
          </button>
        </div>
      </div>
    </div>
  )
}
