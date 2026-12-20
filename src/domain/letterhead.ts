/**
 * Membrete del informe. Cada perfil de médico tiene el suyo (#9) y viaja con el perfil a la nube.
 */
export interface Letterhead {
  /** Ej. "Dra. Ana Pérez". Va en la ficha (médico tratante) y en la firma. */
  name: string
  /** Ej. "Otorrinolaringología" */
  specialty: string
  /** Una línea libre: dirección, teléfono, correo. Va al pie. */
  contact: string
  /** Centro o marca, ej. "Clínica Ejemplo". Va arriba si no hay logo, y al pie. */
  brand?: string
  /** Lema del centro, ej. "Cuidamos tu bienestar". Va bajo el nombre del centro. */
  tagline?: string
  /** Cómo se arma el encabezado del PDF. */
  headerStyle?: HeaderStyle
  /** Logo del centro como data URL (PNG o JPEG), ya achicado en la app. */
  logo?: string
}

export type HeaderStyle = 'claro' | 'franja' | 'centrado'
export const HEADER_STYLES: { id: HeaderStyle; label: string }[] = [
  { id: 'claro', label: 'Claro: logo y centro a la izquierda' },
  { id: 'franja', label: 'Franja azul (usa el logo claro)' },
  { id: 'centrado', label: 'Centrado' },
]

export type LetterheadTextField = Exclude<keyof Letterhead, 'logo' | 'headerStyle'>

export const LETTERHEAD_LIMITS: Record<LetterheadTextField, number> = {
  name: 80,
  specialty: 80,
  contact: 120,
  brand: 60,
  tagline: 90,
}

/** Tope del logo en caracteres de data URL (~300 KB de imagen). */
export const LOGO_MAX_CHARS = 400_000

export const EMPTY_LETTERHEAD: Letterhead = { name: '', specialty: '', contact: '', brand: '' }

const LOGO_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/

/** El logo solo se acepta si es PNG o JPEG en base64 y no es enorme. */
export function isValidLogo(v: unknown): v is string {
  return typeof v === 'string' && v.length <= LOGO_MAX_CHARS && LOGO_RE.test(v)
}

/** Recorta cada campo a su largo máximo y quita espacios sobrantes. */
export function cleanLetterhead(input: Partial<Letterhead>): Letterhead {
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  return {
    name: clean(input.name, LETTERHEAD_LIMITS.name),
    specialty: clean(input.specialty, LETTERHEAD_LIMITS.specialty),
    contact: clean(input.contact, LETTERHEAD_LIMITS.contact),
    brand: clean(input.brand, LETTERHEAD_LIMITS.brand),
    tagline: clean(input.tagline, LETTERHEAD_LIMITS.tagline),
    ...(HEADER_STYLES.some((h) => h.id === input.headerStyle) ? { headerStyle: input.headerStyle } : {}),
    ...(isValidLogo(input.logo) ? { logo: input.logo } : {}),
  }
}

/** Bytes y formato del logo para incrustarlo en el PDF. */
export function logoBytes(logo: string): { bytes: Uint8Array; format: 'png' | 'jpg' } | null {
  if (!isValidLogo(logo)) return null
  const [head, b64] = logo.split(',')
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { bytes, format: head.includes('png') ? 'png' : 'jpg' }
}
