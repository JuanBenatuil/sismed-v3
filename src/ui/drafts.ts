/** Lo escrito sin guardar queda en este equipo, para no perderlo al salir de la sección (#102). */
export function loadDraft<T>(key: string): T | undefined {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? undefined
  } catch {
    return undefined
  }
}

/** Sin valor, borra el borrador. */
export function saveDraft(key: string, value?: unknown) {
  if (value === undefined) localStorage.removeItem(key)
  else localStorage.setItem(key, JSON.stringify(value))
}
