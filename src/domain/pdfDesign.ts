/**
 * Diseño del PDF del informe: identidad del centro (logo, nombre, lema), encabezado y colores.
 * La app trae solo un diseño básico neutro. Los diseños de cada centro se importan como archivo
 * y viajan con el perfil a la nube: nunca viven en el código ni en el repo.
 */
export type HeaderStyle = 'claro' | 'franja' | 'centrado'

export const HEADER_STYLES: HeaderStyle[] = ['claro', 'franja', 'centrado']

export interface PdfDesign {
  id: string
  /** Nombre para elegirlo en Ajustes, ej. "Franja azul". */
  name: string
  headerStyle: HeaderStyle
  colors: {
    /** Títulos, líneas fuertes, franja y pie. */
    primary: string
    /** Líneas de acento sobre fondo blanco. */
    accent: string
    /** Texto suave sobre la franja y el pie (lema, fecha, contacto). El nombre va en blanco. */
    onPrimary: string
  }
  /** Nombre del centro, ej. "Clínica Ejemplo". Si falta, se usa el nombre del médico. */
  brand?: string
  /** Lema bajo el nombre del centro. */
  tagline?: string
  /** Logo como data URL PNG o JPEG. */
  logo?: string
  /** Rótulos de la ficha del paciente (#57), ej. "Historia" en vez de "RUN". */
  labels?: Partial<FichaLabels>
}

export interface FichaLabels {
  /** Rótulo del RUN. */
  run: string
  /** Rótulo del motivo o comentario de la consulta. */
  reason: string
}

export const DEFAULT_LABELS: FichaLabels = { run: 'RUN', reason: 'Motivo' }

export const DESIGN_LIMITS = { name: 40, brand: 60, tagline: 90, label: 20, perProfile: 10 } as const

/** Tope del logo en caracteres de data URL (~300 KB de imagen). */
export const LOGO_MAX_CHARS = 400_000

export const BASIC_DESIGN: PdfDesign = {
  id: 'basico',
  name: 'Básico',
  headerStyle: 'claro',
  colors: { primary: '#12436B', accent: '#9DB6C6', onPrimary: '#DCE9F3' },
}

const LOGO_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/
const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function isValidLogo(v: unknown, max = LOGO_MAX_CHARS): v is string {
  return typeof v === 'string' && v.length <= max && LOGO_RE.test(v)
}

/** Deja un diseño válido o null si no tiene forma de diseño. */
export function cleanDesign(raw: unknown): PdfDesign | null {
  const d = raw as Partial<PdfDesign> | null
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id.trim()) return null
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const color = (v: unknown, fallback: string) => (typeof v === 'string' && HEX_RE.test(v) ? v : fallback)
  const c = (d.colors ?? {}) as Partial<PdfDesign['colors']>
  const brand = text(d.brand, DESIGN_LIMITS.brand)
  const tagline = text(d.tagline, DESIGN_LIMITS.tagline)
  const l = (d.labels ?? {}) as Partial<FichaLabels>
  const labels = {
    ...(text(l.run, DESIGN_LIMITS.label) ? { run: text(l.run, DESIGN_LIMITS.label) } : {}),
    ...(text(l.reason, DESIGN_LIMITS.label) ? { reason: text(l.reason, DESIGN_LIMITS.label) } : {}),
  }
  return {
    id: d.id.trim().slice(0, 60),
    name: text(d.name, DESIGN_LIMITS.name) || 'Diseño',
    headerStyle: HEADER_STYLES.includes(d.headerStyle as HeaderStyle)
      ? (d.headerStyle as HeaderStyle)
      : 'claro',
    colors: {
      primary: color(c.primary, BASIC_DESIGN.colors.primary),
      accent: color(c.accent, BASIC_DESIGN.colors.accent),
      onPrimary: color(c.onPrimary, BASIC_DESIGN.colors.onPrimary),
    },
    ...(brand ? { brand } : {}),
    ...(tagline ? { tagline } : {}),
    ...(isValidLogo(d.logo) ? { logo: d.logo } : {}),
    ...(Object.keys(labels).length ? { labels } : {}),
  }
}

/** Rótulos de la ficha del diseño, con los de la app donde falten. */
export function fichaLabels(design: PdfDesign): FichaLabels {
  return { ...DEFAULT_LABELS, ...design.labels }
}

/** Lista limpia, sin repetidos ni el básico (que siempre está), con tope por perfil. */
export function cleanDesigns(raw: unknown): PdfDesign[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>([BASIC_DESIGN.id])
  const out: PdfDesign[] = []
  for (const r of raw) {
    const d = cleanDesign(r)
    if (d && !seen.has(d.id) && out.length < DESIGN_LIMITS.perProfile) {
      seen.add(d.id)
      out.push(d)
    }
  }
  return out
}

/** Lee un archivo de diseños: `{ "designs": [...] }`, una lista o un solo diseño. */
export function parseDesignFile(json: string): PdfDesign[] {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new Error('El archivo no es un diseño de SisMed.')
  }
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { designs?: unknown })?.designs)
      ? (raw as { designs: unknown[] }).designs
      : [raw]
  const designs = cleanDesigns(list)
  if (!designs.length) throw new Error('El archivo no trae ningún diseño válido.')
  return designs
}

/** Une diseños: los importados reemplazan a los que tienen el mismo id. */
export function addDesigns(current: PdfDesign[], incoming: PdfDesign[]): PdfDesign[] {
  const ids = new Set(incoming.map((d) => d.id))
  return cleanDesigns([...current.filter((d) => !ids.has(d.id)), ...incoming])
}

/** Diseño elegido del perfil, o el básico. */
export function activeDesign(designs: PdfDesign[] | undefined, id: string | undefined): PdfDesign {
  return designs?.find((d) => d.id === id) ?? BASIC_DESIGN
}

/** Bytes y formato de una imagen (logo o firma) para incrustarla en el PDF. */
export function logoBytes(logo: string): { bytes: Uint8Array; format: 'png' | 'jpg' } | null {
  if (!LOGO_RE.test(logo)) return null
  const [head, b64] = logo.split(',')
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { bytes, format: head.includes('png') ? 'png' : 'jpg' }
}
