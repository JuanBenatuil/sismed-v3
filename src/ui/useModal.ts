import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'

/**
 * Teclado de una ventana emergente: el foco entra al elemento con `data-autofocus` (o al primero), Tab no
 * sale a la pantalla de atrás, Escape cierra y al cerrar el foco vuelve a donde estaba.
 */
export function useModal<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const before = document.activeElement
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    ;(ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0])?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current()
      if (e.key !== 'Tab') return
      const list = items()
      const at = list.indexOf(document.activeElement as HTMLElement)
      const edge = e.shiftKey ? 0 : list.length - 1
      if (at !== -1 && at !== edge) return
      e.preventDefault()
      list.at(e.shiftKey ? -1 : 0)?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [])
  return ref
}
