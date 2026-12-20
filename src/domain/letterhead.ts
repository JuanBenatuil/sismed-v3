/**
 * Membrete del informe. Mientras no existan perfiles (#9) se guarda en este equipo (Ajustes).
 * Con los perfiles, cada médico tendrá el suyo.
 */
export interface Letterhead {
  /** Ej. "Dra. Ana Pérez" */
  name: string
  /** Ej. "Otorrinolaringología" */
  specialty: string
  /** Una línea libre: dirección, teléfono, correo. */
  contact: string
}

export const LETTERHEAD_LIMITS = {
  name: 80,
  specialty: 80,
  contact: 120,
} as const

export const EMPTY_LETTERHEAD: Letterhead = { name: '', specialty: '', contact: '' }

/** Recorta cada campo a su largo máximo y quita espacios sobrantes. */
export function cleanLetterhead(input: Partial<Letterhead>): Letterhead {
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  return {
    name: clean(input.name, LETTERHEAD_LIMITS.name),
    specialty: clean(input.specialty, LETTERHEAD_LIMITS.specialty),
    contact: clean(input.contact, LETTERHEAD_LIMITS.contact),
  }
}
