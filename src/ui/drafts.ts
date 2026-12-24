import { useEffect, useState } from 'react'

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

/** Claves de los formularios de pacientes. Siempre por perfil: cada médico ve solo lo suyo. */
export const draftKeys = {
  /** `run`: consulta nueva empezada desde la ficha de ese paciente. */
  consultation: (profileId = '', run = '') => `sismed.consultDraft.${profileId}.${run}`,
  /** `patientId`: edición de una ficha; sin él, paciente nuevo. */
  patient: (profileId = '', patientId = '') => `sismed.patientDraft.${profileId}.${patientId}`,
  /** Formato del correo del informe (#120). */
  mail: (profileId = '') => `sismed.mailDraft.${profileId}`,
}

/**
 * Estado de un formulario que sobrevive a salir de la pantalla. Se borra con `discard` o al
 * volver a dejarlo como partió (`clean`).
 */
export function useDraft<T>(
  key: string,
  clean: () => T,
  {
    accept = () => true,
    normalize = (value: T) => value,
  }: { accept?: (draft: T) => boolean; normalize?: (value: T) => T } = {},
) {
  const [start] = useState(() => {
    const empty = clean()
    const draft = loadDraft<T>(key)
    const value = draft && accept(draft) ? draft : empty
    return { empty, value }
  })
  const [value, setValue] = useState(start.value)
  useEffect(() => {
    // Sin tocar nada no se escribe: así no pisa un borrador que no se quiso usar.
    if (value === start.value) return
    const next = normalize(value)
    saveDraft(key, JSON.stringify(next) === JSON.stringify(start.empty) ? undefined : next)
  })
  return [value, setValue, () => saveDraft(key)] as const
}
