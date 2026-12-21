import { useEffect, useState } from 'react'

export const APP_VERSION = __APP_VERSION__

/**
 * Aviso de versión nueva (ADR 0011). El service worker nuevo se descarga solo y queda esperando;
 * `update()` lo activa y recarga la app cuando el médico lo decide.
 */
export function useAppUpdate() {
  const [update, setUpdate] = useState<(() => void) | undefined>()
  useEffect(() => {
    if (!import.meta.env.PROD) return
    let timer: ReturnType<typeof setInterval> | undefined
    let cancelled = false
    void import('virtual:pwa-register').then(({ registerSW }) => {
      if (cancelled) return
      const apply = registerSW({
        onNeedRefresh: () => setUpdate(() => () => void apply(true)),
        onRegisteredSW: (_url, reg) => {
          // Busca versión nueva cada hora; no solo al abrir la app.
          if (reg) timer = setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000)
        },
      })
    })
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])
  return update
}
