import { cleanLetterhead, type Letterhead } from './letterhead'
import { cleanMail, type MailFormat } from './mail'
import { cleanDesigns, isValidLogo, type PdfDesign } from './pdfDesign'
import { cleanTemplates, DEFAULT_TEMPLATES, type ReportTemplate } from './reportTemplate'

/** Perfil de médico, tipo Netflix y sin PIN (ADR 0002). Ordena carpetas y lleva su membrete. */
export interface Profile {
  id: string
  name: string
  letterhead: Letterhead
  /** Plantillas de informe del médico (#35). */
  templates: ReportTemplate[]
  /** Diseños del PDF importados para este perfil (#56). El básico no se guarda: siempre está. */
  designs?: PdfDesign[]
  /** Diseño elegido; si falta o no existe, se usa el básico. */
  designId?: string
  /** Imagen de la firma o timbre del médico (PNG o JPEG como data URL), va sobre la línea de firma (#58). */
  signature?: string
  /** Formato del correo con el informe (#120); sin él se usa el de la app. */
  mail?: MailFormat
  createdAt: string
  updatedAt: string
}

export const PROFILE_LIMITS = { name: 40 } as const

/** Tope de la firma en caracteres de data URL (~220 KB de imagen). */
export const SIGNATURE_MAX_CHARS = 300_000

export function isValidSignature(v: unknown): v is string {
  return isValidLogo(v, SIGNATURE_MAX_CHARS)
}

export function cleanProfileName(name: string) {
  return name.replace(/\s+/g, ' ').trim().slice(0, PROFILE_LIMITS.name)
}

/** "DR. JUAN BENATUIL" → "JB". Ignora el título (Dr., Dra.). */
export function profileInitials(name: string) {
  const words = name
    .split(/\s+/)
    .filter((w) => w && !/^(dr|dra|drs)\.?$/i.test(w))
    .map((w) => w.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean)
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return picked.map((w) => w[0].toUpperCase()).join('') || '?'
}

export function newProfile(name: string, letterhead: Letterhead, now = new Date()): Profile {
  const iso = now.toISOString()
  return {
    id: crypto.randomUUID(),
    name: cleanProfileName(name),
    letterhead: cleanLetterhead(letterhead),
    templates: DEFAULT_TEMPLATES,
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Une dos listas por id; gana la versión más nueva. Nunca se pierde un perfil. */
export function mergeProfiles(a: Profile[], b: Profile[]): Profile[] {
  const byId = new Map<string, Profile>()
  for (const p of [...a, ...b]) {
    const prev = byId.get(p.id)
    if (!prev || p.updatedAt > prev.updatedAt) byId.set(p.id, p)
  }
  return [...byId.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt))
}

/** Lee perfiles de JSON externo (Drive o equipo) descartando lo que no tenga forma de perfil. */
export function parseProfiles(raw: unknown): Profile[] {
  const list = Array.isArray(raw) ? raw : (raw as { profiles?: unknown })?.profiles
  if (!Array.isArray(list)) return []
  return list
    .filter((p): p is Profile => typeof p?.id === 'string' && typeof p?.name === 'string')
    .map((p) => ({
      id: p.id,
      name: cleanProfileName(p.name),
      letterhead: cleanLetterhead(p.letterhead ?? {}),
      templates: cleanTemplates(p.templates),
      ...(Array.isArray(p.designs) && p.designs.length ? { designs: cleanDesigns(p.designs) } : {}),
      ...(typeof p.designId === 'string' ? { designId: p.designId } : {}),
      ...(isValidSignature(p.signature) ? { signature: p.signature } : {}),
      ...(cleanMail(p.mail) ? { mail: cleanMail(p.mail) } : {}),
      createdAt: String(p.createdAt ?? ''),
      updatedAt: String(p.updatedAt ?? ''),
    }))
}
