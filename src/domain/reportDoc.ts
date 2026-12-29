/**
 * Informe con formato (#68, ADR 0014).
 *
 * El informe se guarda como TEXTO con un formato mínimo y cerrado (nunca HTML):
 * - `## Subtítulo`
 * - `**negrita**`, `*cursiva*`, `++subrayado++`
 * - `- ítem` y `1. ítem` (listas); cada tabulación al inicio es un nivel más
 * - tabulaciones al inicio de un párrafo = sangría
 * - `\` antes de un carácter lo deja literal.
 *
 * Así el informe sigue siendo un string (sincroniza, se busca y cabe en las plantillas como antes),
 * el editor y el PDF lo leen con este mismo módulo, y un texto plano antiguo sigue siendo válido.
 */

export interface Run {
  text: string
  b?: true
  i?: true
  u?: true
}

export type Block =
  | { type: 'p'; indent: number; runs: Run[] }
  | { type: 'h'; runs: Run[] }
  /** `start`: número con que parte una lista numerada cuando no es 1. */
  | { type: 'ul' | 'ol'; level: number; runs: Run[]; start?: number }

export const MAX_INDENT = 4
export const MAX_LIST_LEVEL = 3

const MARKS = ['b', 'i', 'u'] as const
type MarkKey = (typeof MARKS)[number]
const TOKEN: Record<MarkKey, string> = { b: '**', i: '*', u: '++' }

const HEADING = /^##(?:\s+(.*))?$/
const BULLET = /^[-•*](?:\s+(.*))?$/
const ORDERED = /^(\d{1,2})[.)](?:\s+(.*))?$/
/** Desde este largo, una línea sin punto final puede ser una línea cortada a la mitad (texto pegado). */
const WRAPPED_MIN = 50

// ---------- Leer ----------

/** Lee el informe guardado. Un texto antiguo sin formato se interpreta como lo hacía el PDF. */
export function parseReport(text: string): Block[] {
  const source = text.replace(/\r\n?/g, '\n')
  const legacy = !hasMarkup(source)
  const blocks: Block[] = []
  let lastLine = ''
  for (const raw of source.split('\n')) {
    const tabs = /^\t*/.exec(raw)![0].length
    const line = raw.slice(tabs).replace(/^ +/, '').trimEnd()
    const previous = lastLine
    lastLine = line
    if (!line) {
      blocks.push({ type: 'p', indent: 0, runs: [] })
      continue
    }
    const last = blocks[blocks.length - 1]
    if (last && last.type !== 'h' && last.runs.length && continues(previous, line)) {
      const rest = legacy ? [{ text: line }] : parseInline(line)
      last.runs = mergeRuns([...last.runs, { text: ' ' }, ...rest])
      continue
    }
    if (legacy) {
      blocks.push(...legacyLine(line))
      continue
    }
    const h = HEADING.exec(line)
    if (h) {
      blocks.push({ type: 'h', runs: parseInline(h[1] ?? '') })
      continue
    }
    const ul = /^[-•](?:\s+(.*))?$/.exec(line)
    if (ul) {
      blocks.push({ type: 'ul', level: Math.min(tabs, MAX_LIST_LEVEL), runs: parseInline(ul[1] ?? '') })
      continue
    }
    const ol = ORDERED.exec(line)
    if (ol) {
      blocks.push(ordered(Math.min(tabs, MAX_LIST_LEVEL), Number(ol[1]), parseInline(ol[2] ?? '')))
      continue
    }
    blocks.push({ type: 'p', indent: Math.min(tabs, MAX_INDENT), runs: parseInline(line) })
  }
  return keepFirstStarts(trimEmpty(blocks))
}

/**
 * ¿La línea sigue la frase de la anterior? Pasa al pegar texto de un PDF o de otro documento, que
 * trae un salto en cada línea: partía los párrafos antes del margen y reiniciaba la numeración.
 */
function continues(previous: string, line: string): boolean {
  const before = previous.replace(/(\*\*|\+\+|\*)+$/, '')
  return (
    before.length >= WRAPPED_MIN &&
    !/[.:;!?]$/.test(before) &&
    /^\p{Ll}/u.test(line) &&
    !/^[^:]{2,30}:/.test(line)
  )
}

const ordered = (level: number, n: number, runs: Run[]): Block => ({
  type: 'ol',
  level,
  runs,
  ...(n > 1 ? { start: n } : {}),
})

/** Solo el primer ítem de cada lista manda desde qué número se cuenta. */
function keepFirstStarts(blocks: Block[]): Block[] {
  /** Niveles con una numeración ya andando. */
  const running: boolean[] = []
  return blocks.map((b) => {
    if (b.type !== 'ol' && b.type !== 'ul') {
      running.length = 0
      return b
    }
    running.length = b.level + 1
    const first = !running[b.level]
    running[b.level] = b.type === 'ol'
    if (first || !b.start) return b
    const { start: _, ...rest } = b
    return rest
  })
}

/** ¿El texto ya usa el formato? Si no, es un informe o plantilla de antes de #68. */
export function hasMarkup(text: string): boolean {
  return /\*\*|\+\+|\\|^\t|\n\t|(^|\n)##(\s|$)|(^|\n)\*[^*\s]/.test(text) || /\*[^*\n]+\*/.test(text)
}

/**
 * Cómo el PDF leía el texto plano (antes de #68), para que los informes antiguos se vean igual:
 * "CONCLUSIÓN: …" → subtítulo; "Nariz: …" → rótulo en negrita; "1. …" / "- …" → lista.
 */
function legacyLine(line: string): Block[] {
  const heading = /^([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ ]{2,40}?)\s*(?:[:.]\s*(.*))?$/u.exec(line)
  if (heading) {
    const rest = (heading[2] ?? '').trim()
    const title = heading[1].trim()
    const h: Block = { type: 'h', runs: [{ text: title.charAt(0) + title.slice(1).toLowerCase() }] }
    return rest ? [h, { type: 'p', indent: 0, runs: [{ text: rest }] }] : [h]
  }
  const ol = ORDERED.exec(line)
  if (ol) return [ordered(0, Number(ol[1]), ol[2] ? [{ text: ol[2] }] : [])]
  const ul = BULLET.exec(line)
  if (ul) return [{ type: 'ul', level: 0, runs: ul[1] ? [{ text: ul[1] }] : [] }]
  const labeled = /^([^:]{2,30}?)\s*:\s*(.*)$/u.exec(line)
  if (labeled && labeled[1].split(' ').length <= 4) {
    const runs: Run[] = [{ text: `${labeled[1]}:`, b: true }]
    if (labeled[2]) runs.push({ text: ` ${labeled[2]}` })
    return [{ type: 'p', indent: 0, runs }]
  }
  return [{ type: 'p', indent: 0, runs: [{ text: line }] }]
}

/** Negrita, cursiva y subrayado dentro de una línea. Un marcador sin cerrar llega hasta el final. */
export function parseInline(text: string): Run[] {
  const runs: Run[] = []
  const on: Record<MarkKey, boolean> = { b: false, i: false, u: false }
  let buf = ''
  const flush = () => {
    if (buf) runs.push(withMarks(buf, on))
    buf = ''
  }
  for (let k = 0; k < text.length; k++) {
    const ch = text[k]
    if (ch === '\\' && k + 1 < text.length) {
      buf += text[++k]
    } else if (ch === '*' && text[k + 1] === '*') {
      flush()
      on.b = !on.b
      k++
    } else if (ch === '+' && text[k + 1] === '+') {
      flush()
      on.u = !on.u
      k++
    } else if (ch === '*') {
      flush()
      on.i = !on.i
    } else {
      buf += ch === '\t' ? ' ' : ch
    }
  }
  flush()
  return mergeRuns(runs)
}

function withMarks(text: string, on: Record<MarkKey, boolean>): Run {
  const r: Run = { text }
  for (const m of MARKS) if (on[m]) r[m] = true
  return r
}

const sameMarks = (a: Run, b: Run) => MARKS.every((m) => !!a[m] === !!b[m])

/** Une trozos seguidos con el mismo formato y quita los vacíos. */
export function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    if (!r.text) continue
    const last = out[out.length - 1]
    if (last && sameMarks(last, r)) last.text += r.text
    else out.push({ ...r })
  }
  return out
}

function trimEmpty(blocks: Block[]): Block[] {
  const isEmpty = (b: Block) => b.type === 'p' && b.runs.length === 0
  let start = 0
  let end = blocks.length
  while (start < end && isEmpty(blocks[start])) start++
  while (end > start && isEmpty(blocks[end - 1])) end--
  return blocks.slice(start, end)
}

// ---------- Escribir ----------

/** Escapa lo que el lector tomaría como formato. */
function escapeText(text: string): string {
  return text.replace(/\t/g, ' ').replace(/[\\*+]/g, (c) => `\\${c}`)
}

export function serializeInline(runs: Run[]): string {
  let out = ''
  const on: Record<MarkKey, boolean> = { b: false, i: false, u: false }
  for (const r of mergeRuns(runs)) {
    for (const m of MARKS) {
      if (on[m] !== !!r[m]) {
        out += TOKEN[m]
        on[m] = !!r[m]
      }
    }
    out += escapeText(r.text)
  }
  for (const m of MARKS) if (on[m]) out += TOKEN[m]
  return out
}

/** Un párrafo que empieza como lista o subtítulo se protege con "\" para que siga siendo párrafo. */
function protectStart(s: string): string {
  return /^(##|[-•]|\d{1,2}[.)])(\s|$)/.test(s) ? `\\${s}` : s
}

export function serializeReport(blocks: Block[]): string {
  const counters: number[] = []
  const lines = blocks.map((b) => {
    const text = serializeInline(b.runs)
    if (b.type === 'h') {
      counters.length = 0
      return `## ${text}`
    }
    if (b.type === 'p') {
      counters.length = 0
      if (!text) return ''
      return '\t'.repeat(clamp(b.indent, MAX_INDENT)) + protectStart(text)
    }
    const level = clamp(b.level, MAX_LIST_LEVEL)
    counters.length = level + 1
    counters[level] = b.type !== 'ol' ? 0 : counters[level] ? counters[level] + 1 : (b.start ?? 1)
    const marker = b.type === 'ol' ? `${counters[level]}.` : '-'
    return `${'\t'.repeat(level)}${marker} ${text}`
  })
  const out = lines.join('\n').replace(/\n+$/, '')
  if (!out || hasMarkup(out)) return out
  // Sin ningún formato se leería como un informe antiguo ("Nariz:" en negrita, etc.). Si eso cambia
  // algo, una barra invertida al inicio del primer párrafo lo marca como nuevo sin cambiar lo que se ve.
  const all = out.split('\n')
  const k = all.findIndex((l) => l && !/^([-•]|\d{1,2}[.)])(\s|$)/.test(l))
  if (k < 0) return out
  all[k] = `\\${all[k]}`
  const marked = all.join('\n')
  return JSON.stringify(parseReport(out)) === JSON.stringify(parseReport(marked)) ? out : marked
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.floor(n) || 0))

/** Texto sin formato (para contar caracteres y buscar). */
export function plainText(blocks: Block[]): string {
  return blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n')
}

/** Número de cada ítem de lista numerada (por nivel, se reinicia al cortar la lista). */
export function listNumbers(blocks: Block[]): (number | undefined)[] {
  const counters: number[] = []
  return blocks.map((b) => {
    if (b.type !== 'ol' && b.type !== 'ul') {
      counters.length = 0
      return undefined
    }
    counters.length = b.level + 1
    if (b.type === 'ul') {
      counters[b.level] = 0
      return undefined
    }
    counters[b.level] = counters[b.level] ? counters[b.level] + 1 : (b.start ?? 1)
    return counters[b.level]
  })
}

/**
 * Partes de la plantilla que quedaron sin escribir: puntos vacíos ("1.") o rótulos sin nada después
 * ("Laringe:"). Las nombra por su rótulo o, si no tienen, por el subtítulo donde están.
 */
export function unfilledParts(text: string): string[] {
  const parts = new Set<string>()
  let heading = ''
  const blocks = parseReport(text)
  const textOf = (b?: Block) =>
    b?.runs
      .map((r) => r.text)
      .join('')
      .trim() ?? ''
  blocks.forEach((b, i) => {
    const own = textOf(b)
    if (b.type === 'h') {
      heading = own
      return
    }
    if (own ? !own.endsWith(':') : b.type === 'p') return
    // Un rótulo puede seguir más abajo: en puntos más adentro o, si es un párrafo, en lo que viene.
    const next = blocks.slice(i + 1).find((n) => n.type !== 'p' || textOf(n))
    const continues =
      b.type === 'p'
        ? next && next.type !== 'h' && !(next.type === 'p' && textOf(next).endsWith(':'))
        : next && 'level' in next && next.level > b.level
    if (!continues) parts.add(own.replace(/\s*:$/, '') || heading || 'un punto de la lista')
  })
  return [...parts]
}
