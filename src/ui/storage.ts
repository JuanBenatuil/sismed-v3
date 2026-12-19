import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { StoragePort } from '../ports/StoragePort'

export const StorageContext = createContext<StoragePort | null>(null)

export function useStorage(): StoragePort {
  const store = useContext(StorageContext)
  if (!store) throw new Error('Falta <StorageContext.Provider>')
  return store
}

/** Carga datos del almacenamiento; vuelve a cargar cuando cambia `key`. */
export function useLoad<T>(load: (store: StoragePort) => Promise<T>, key: string): T | undefined {
  const store = useStorage()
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
  }, [store, key])
  return data
}
