import { LIMITS, normalizeText } from './patient'
import { checkDigit } from './run'

/**
 * Lectura de informes antiguos (#62): qué RUN, nombre y fecha trae el texto de un PDF.
 * No conoce cómo están ordenadas las carpetas: solo mira el texto y el nombre del archivo.
 * Lo que no se puede leer con seguridad se deja sin valor (nunca se adivina).
 */

export interface RunCandidate {
  body: number
  /** Venía junto a "RUN", "RUT", "C.I." o "Historia". */
  labeled: boolean
}

const LABEL = String.raw`(?:R\.?\s?U\.?\s?[NT]\.?|C\.\s?I\.?|C[ée]dula(?:\s+de\s+identidad)?|Historia(?:\s+cl[íi]nica)?)`
// Con guion (12.345.678-5 o 12345678-5): sirve en cualquier parte del texto.
const RUN_DASH = /(?<![\d.])(\d{1,2}\.\d{3}\.\d{3}|\d{7,8})\s?[-‐–]\s?([\dkK])(?!\d)/g
// Sin guion (123456785) solo junto a su rótulo: un número suelto puede ser un teléfono.
const RUN_LABELED = new RegExp(
  String.raw`${LABEL}[^\d\n]{0,12}?(\d{1,2}\.?\d{3}\.?\d{3})\s?[-‐–]?\s?([\dkK])(?!\d)`,
  'gi',
)
const LABEL_BEFORE = new RegExp(String.raw`${LABEL}[^\d\n]{0,12}$`, 'i')

function validBody(bodyText: string, dv: string): number | undefined {
  const body = Number(bodyText.replace(/\./g, ''))
  if (!Number.isInteger(body) || body < 1_000_000 || body > 99_999_999) return undefined
  return checkDigit(body) === dv.toUpperCase() ? body : undefined
}

/** Todos los RUN válidos (dígito verificador correcto) que aparecen en el texto, sin repetir. */
export function findRunCandidates(text: string): RunCandidate[] {
  const found = new Map<number, boolean>()
  const add = (body: number | undefined, labeled: boolean) => {
    if (body !== undefined) found.set(body, (found.get(body) ?? false) || labeled)
  }
  for (const m of text.matchAll(RUN_LABELED)) add(validBody(m[1], m[2]), true)
  for (const m of text.matchAll(RUN_DASH)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index)
    add(validBody(m[1], m[2]), LABEL_BEFORE.test(before))
  }
  return [...found].map(([body, labeled]) => ({ body, labeled }))
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]
const DATE_PATTERNS = [
  /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/g,
  /(?<!\d)(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/g,
  /(?<!\d)(\d{1,2})(?:\s+de)?\s+([a-záéíóú]+)(?:\s+(?:de|del))?\s+(\d{4})(?!\d)/gi,
]

const pad = (n: number) => String(n).padStart(2, '0')

function toIso(y: number, m: number, d: number, today: Date): string | undefined {
  if (y < 100) y += y <= today.getFullYear() % 100 ? 2000 : 1900
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return undefined
  if (y < 1980 || date > today) return undefined
  return `${y}-${pad(m)}-${pad(d)}`
}

interface DateHit {
  iso: string
  index: number
}

/** Fechas válidas en el texto, en orden de aparición. */
function datesIn(text: string, today: Date): DateHit[] {
  const hits: DateHit[] = []
  DATE_PATTERNS.forEach((re, kind) => {
    for (const m of text.matchAll(re)) {
      let iso: string | undefined
      if (kind === 0) iso = toIso(Number(m[3]), Number(m[2]), Number(m[1]), today)
      else if (kind === 1) iso = toIso(Number(m[1]), Number(m[2]), Number(m[3]), today)
      else {
        const month = MONTHS.indexOf(normalizeText(m[2]).replace('setiembre', 'septiembre'))
        if (month >= 0) iso = toIso(Number(m[3]), month + 1, Number(m[1]), today)
      }
      if (iso) hits.push({ iso, index: m.index })
    }
  })
  return hits.sort((a, b) => a.index - b.index)
}

const DATE_LABEL = /fecha(?!\s+de\s+nac)[^\n\d]{0,40}$/i
const BIRTH_LABEL = /(nac(?:imiento|\.)?|f\.?\s?n\.?)[^\n\d]{0,20}$/i

/**
 * Fecha del informe: la que va junto a "Fecha" (que no sea de nacimiento); si no, la primera que
 * no sea de nacimiento. AAAA-MM-DD o `undefined`.
 */
export function findReportDate(text: string, today = new Date()): string | undefined {
  const hits = datesIn(text, today)
  const context = (h: DateHit) => text.slice(Math.max(0, h.index - 45), h.index)
  const labeled = hits.find((h) => DATE_LABEL.test(context(h)) && !BIRTH_LABEL.test(context(h)))
  return (labeled ?? hits.find((h) => !BIRTH_LABEL.test(context(h))))?.iso
}

/** Fecha escrita en el nombre de un archivo ("2021-05-03 informe.pdf", "informe 03-05-2021.pdf"). */
export function dateFromFileName(fileName: string, today = new Date()): string | undefined {
  return datesIn(fileName.replace(/_/g, ' '), today)[0]?.iso
}

const NAME_STOP = String.raw`(?:R\.?\s?U\.?\s?[NT]|C\.\s?I|Edad|Fecha|Historia|Sexo|Previsi[oó]n|Rut|Tel[ée]fono|Correo|Email|M[ée]dico|Tratante|Examen|Estudio|Procedencia|Diagn[oó]stico|Motivo|Comentario)\b`
const NAME_LABEL = new RegExp(
  String.raw`(?:Nombre(?:\s+del?\s+paciente|\s+completo)?|Paciente|Sr\.?\(?a?\)?)\s*[:\-]\s*([A-Za-zÁÉÍÓÚÜÑáéíóúüñ'´.\s]{3,120}?)(?=\s{2,}|\n|\s*${NAME_STOP}|[,;:\d]|$)`,
  'i',
)

/** "JUAN PÉREZ soto" → "Juan Pérez Soto". */
export function titleCase(name: string): string {
  return name
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
}

function cleanName(raw: string): string | undefined {
  const name = raw
    .replace(/[´']/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/, '')
    .trim()
  const words = name.split(' ').filter((w) => /\p{L}{2,}/u.test(w))
  if (words.length < 2 || name.length > LIMITS.name) return undefined
  return titleCase(name)
}

/** Nombre junto a "Paciente:" o "Nombre:". Al menos dos palabras. */
export function findPatientName(text: string): string | undefined {
  const m = NAME_LABEL.exec(text)
  return m ? cleanName(m[1]) : undefined
}

const FILE_STOPWORDS = new Set([
  'informe',
  'informes',
  'examen',
  'estudio',
  'copia',
  'documento',
  'final',
  'version',
  'pdf',
  'scan',
  'escaneo',
  'de',
  'del',
  'rut',
  'run',
])

/** Nombre sugerido desde el nombre del archivo: quita RUN, fechas, números y palabras comunes. */
export function nameFromFileName(fileName: string): string | undefined {
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_.\-()[\]]+/g, ' ')
    .replace(/\d+\s?[kK]?(?!\p{L})/gu, ' ')
  const words = base.split(/\s+/).filter((w) => w && !FILE_STOPWORDS.has(normalizeText(w)))
  const name = words.filter((w) => /^\p{L}[\p{L}']*$/u.test(w)).join(' ')
  return cleanName(name)
}

export type DateSource = 'texto' | 'nombre del archivo' | 'fecha del archivo'

export interface ReportFacts {
  runs: RunCandidate[]
  /** Del texto ("Paciente: …"). */
  name?: string
  /** Del nombre del archivo, solo como sugerencia. */
  fileName?: string
  date: string
  dateSource: DateSource
  /** Sin texto legible: casi seguro un PDF escaneado. */
  noText: boolean
}

/** Junta todo lo que se sabe de un informe. `lastModified`: fecha del archivo (ms). */
export function analyzeReport(
  text: string,
  fileName: string,
  lastModified: number,
  today = new Date(),
): ReportFacts {
  const noText = text.replace(/\s/g, '').length < 20
  const fromText = noText ? undefined : findReportDate(text, today)
  const fromName = fromText ? undefined : dateFromFileName(fileName, today)
  const d = new Date(lastModified)
  const fromFile = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  return {
    runs: noText ? [] : findRunCandidates(text),
    name: noText ? undefined : findPatientName(text),
    fileName: nameFromFileName(fileName),
    date: fromText ?? fromName ?? fromFile,
    dateSource: fromText ? 'texto' : fromName ? 'nombre del archivo' : 'fecha del archivo',
    noText,
  }
}

/** El tipo de examen: el nombre de una plantilla del perfil que aparezca en el texto. */
export function findKind(text: string, kinds: string[]): string | undefined {
  const t = normalizeText(text)
  return kinds.find((k) => k.trim() && t.includes(normalizeText(k)))
}

export const IMPORTED_KIND = 'Informe anterior'
