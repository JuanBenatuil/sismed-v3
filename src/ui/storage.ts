import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { StoragePort } from '../ports/StoragePort'

export const StorageContext = createContext<StoragePort | null>(null)

export function useStorage(): StoragePort {
  const store = useContext(StorageContext)
  if (!store) throw new Error('Falta <StorageContext.Provider>')
  return store
}

// Cuando llegan datos de otro PC (#8), todas las pantallas vuelven a leer.
let dataVersion = 0
const dataListeners = new Set<() => void>()
export function notifyDataChanged() {
  dataVersion++
  dataListeners.forEach((fn) => fn())
}
function subscribeData(fn: () => void) {
  dataListeners.add(fn)
  return () => void dataListeners.delete(fn)
}

/** Carga datos del almacenamiento; vuelve a cargar cuando cambia `key` o llegan datos de otro PC. */
export function useLoad<T>(load: (store: StoragePort) => Promise<T>, key: string): T | undefined {
  const store = useStorage()
  const version = useSyncExternalStore(subscribeData, () => dataVersion)
  const loadRef = useRef(load)
  const [data, setData] = useState<T>()
  useEffect(() => {
    loadRef.current = load
  })
  useEffect(() => {
    let alive = true
    loadRef.current(store).then((d) => alive && setData(d))
    return () => {
      alive = false
    }
  }, [store, key, version])
  return data
}
