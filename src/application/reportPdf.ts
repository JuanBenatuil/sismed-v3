import {
  PDFDocument,
  StandardFonts,
  rgb,
  setCharacterSpacing,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib'
import type { Consultation } from '../domain/consultation'
import type { Letterhead } from '../domain/letterhead'
import { BASIC_DESIGN, fichaLabels, logoBytes, type PdfDesign } from '../domain/pdfDesign'
import { ageOn, type Patient } from '../domain/patient'
import { listNumbers, parseReport, type Run } from '../domain/reportDoc'
import { formatRun } from '../domain/run'

/** Imagen lista para el PDF (JPEG o PNG). */
export interface PdfPhoto {
  bytes: Uint8Array
  format: 'jpg' | 'png'
  label?: string
}

export interface ReportPdfInput {
  letterhead: Letterhead
  /** Diseño del PDF (#56). Sin diseño se usa el básico de la app. */
  design?: PdfDesign
  /** Firma del médico como data URL PNG o JPEG (#58). Va sobre la línea de firma. */
  signature?: string
  patient: Pick<Patient, 'name' | 'runBody' | 'birthDate'>
  consultation: Pick<Consultation, 'date' | 'kind' | 'report' | 'reason'>
  photos: PdfPhoto[]
  /** Avisa qué caracteres no se pudieron dibujar (emojis, etc.), para que el médico los cambie. */
  onMissing?: (chars: string[]) => void
}

// Tamaño carta (el que usan los informes de la consulta) en puntos, y márgenes.
const PAGE = { w: 612, h: 792 }
const FOOTER_H = 34
const M = { x: 56, top: 44, bottom: FOOTER_H + 40 }
const CONTENT_W = PAGE.w - M.x * 2

// Grises fijos del documento; los colores de marca vienen del diseño elegido.
const hex = (h: string) =>
  rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const INK = hex('#1B1F27')
const MUTED = hex('#5B6475')
const RULE = hex('#C9CFD8')
const WHITE = rgb(1, 1, 1)

const BODY = { size: 10.5, lead: 14.8 }
const CAPTION_LEAD = 10.5

const MONTHS =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ')

/** AAAA-MM-DD → "18 de diciembre de 2026" */
function longDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return y && m && d ? `${d} de ${MONTHS[m - 1]} de ${y}` : iso
}

/** Mismo signo escrito con otro código: se cambia por el que las fuentes sí tienen. */
const SAME_SIGN: Record<string, string> = {
  '\u2007': ' ',
  '\u2009': ' ',
  '\u200a': ' ',
  '\u202f': ' ',
  '\u2010': '-',
  '\u2011': '-',
  '\u2212': '-',
  '\u0394': '\u2206', // Δ
  '\u03a9': '\u2126', // Ω
  '\u03bc': '\u00b5', // μ
}
/** No se ven: se quitan sin avisar. */
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060\ufe00-\ufe0f\ufeff]/g

function plain(text: string) {
  return Array.from(
    text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(INVISIBLE, ''),
  )
    .map((ch) => (ch >= '₀' && ch <= '₉' ? String(ch.charCodeAt(0) - 0x2080) : (SAME_SIGN[ch] ?? ch)))
    .join('')
}

/** Un trozo de línea ya ubicado: texto con su formato, posición y ancho. */
export interface Segment extends Run {
  x: number
  w: number
}

/**
 * Reparte un párrafo con formato (#68) en líneas que caben en `width`. Las palabras no se cortan,
 * salvo las más largas que la línea. `firstWidth` permite una primera línea distinta.
 */
export function layoutRuns(
  runs: Run[],
  width: number,
  measure: (s: string, style: Run) => number,
  firstWidth = width,
): Segment[][] {
  // Palabras (pueden mezclar formatos, ej. "**Nariz**:") con el espacio que las precede.
  type Piece = { text: string; style: Run }
  const words: { pieces: Piece[]; space?: Run }[] = []
  let pending: Run | undefined
  let current: Piece[] | undefined
  for (const r of runs) {
    for (const part of r.text.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) {
        pending = r
        current = undefined
      } else if (current) {
        current.push({ text: part, style: r })
      } else {
        current = [{ text: part, style: r }]
        words.push({ pieces: current, space: pending })
        pending = undefined
      }
    }
  }
  const lines: Segment[][] = [[]]
  let x = 0
  const max = () => (lines.length === 1 ? firstWidth : width)
  const push = (text: string, style: Run) => {
    const w = measure(text, style)
    const line = lines[lines.length - 1]
    const last = line[line.length - 1]
    if (last && MARK_KEYS.every((m) => !!last[m] === !!style[m])) {
      last.text += text
      last.w += w
    } else line.push({ ...style, text, x, w })
    x += w
  }
  const breakLine = () => {
    lines.push([])
    x = 0
  }
  for (const word of words) {
    const wordW = word.pieces.reduce((n, p) => n + measure(p.text, p.style), 0)
    const spaceW = word.space && x > 0 ? measure(' ', word.space) : 0
    if (x > 0 && x + spaceW + wordW > max()) breakLine()
    else if (spaceW) push(' ', word.space!)
    for (const p of word.pieces) {
      if (measure(p.text, p.style) <= max() - x) {
        push(p.text, p.style)
        continue
      }
      // Palabra más larga que la línea: se corta por caracteres.
      for (const ch of p.text) {
        if (x > 0 && x + measure(ch, p.style) > max()) breakLine()
        push(ch, p.style)
      }
    }
  }
  return lines
}

const MARK_KEYS = ['b', 'i', 'u'] as const

/** Arma el PDF del informe en el navegador (ADR 0005, ADR 0010). */
export async function buildReportPdf(input: ReportPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold)
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic)
  const sansItalic = await doc.embedFont(StandardFonts.HelveticaOblique)
  const sansBoldItalic = await doc.embedFont(StandardFonts.HelveticaBoldOblique)
  /** Fuente del cuerpo del informe según el formato del trozo. */
  const bodyFont = (r: Run) => (r.b ? (r.i ? sansBoldItalic : bold) : r.i ? sansItalic : regular)
  // ≥, ≤, →, letras griegas y ✓ no están en Helvetica ni Times: salen de estas dos fuentes estándar.
  const symbol = await doc.embedFont(StandardFonts.Symbol)
  const dingbats = await doc.embedFont(StandardFonts.ZapfDingbats)
  const charsets = new Map<PDFFont, Set<number>>()
  const has = (font: PDFFont, ch: string) => {
    if (!charsets.has(font)) charsets.set(font, new Set(font.getCharacterSet()))
    return charsets.get(font)!.has(ch.codePointAt(0)!)
  }
  const fontFor = (font: PDFFont, ch: string) => [font, symbol, dingbats].find((f) => has(f, ch))
  const missing = new Set<string>()
  /** Deja solo lo que alguna fuente puede dibujar y anota lo que no. */
  const drawable = (font: PDFFont, text: string) =>
    Array.from(plain(text))
      .filter((ch) => {
        if (ch === '\n' || fontFor(font, ch)) return true
        missing.add(ch)
        return false
      })
      .join('')
  /** Parte el texto en tramos según la fuente que tiene cada carácter. */
  const byFont = (s: string, font: PDFFont) => {
    const out: { s: string; font: PDFFont }[] = []
    for (const ch of s) {
      const f = fontFor(font, ch) ?? font
      const last = out[out.length - 1]
      if (last?.font === f) last.s += ch
      else out.push({ s: ch, font: f })
    }
    return out
  }
  const { letterhead: lh, patient, consultation } = input
  doc.setTitle(drawable(regular, `Informe ${consultation.kind} - ${patient.name}`))
  doc.setCreator('SisMed')

  const design = input.design ?? BASIC_DESIGN
  const NAVY = hex(design.colors.primary)
  const ACCENT = hex(design.colors.accent)
  const ACCENT_LIGHT = hex(design.colors.onPrimary)
  /** Incrusta una imagen guardada como data URL; si viene dañada, se omite sin romper el PDF. */
  const embedDataUrl = async (dataUrl?: string) => {
    const data = dataUrl ? logoBytes(dataUrl) : null
    if (!data) return null
    return (data.format === 'png' ? doc.embedPng(data.bytes) : doc.embedJpg(data.bytes)).catch(() => null)
  }
  const logo = await embedDataUrl(design.logo)
  const signature = await embedDataUrl(input.signature)
  const labels = fichaLabels(design)
  // Alto que ocupa el bloque de firma (con imagen, más espacio sobre la línea).
  const SIGN_GAP = signature ? 66 : 46
  const SIGN_H = SIGN_GAP + 30

  let page!: PDFPage
  let y = 0

  const width = (s: string, size: number, font = regular, tracking = 0) =>
    byFont(s, font).reduce((n, p) => n + p.font.widthOfTextAtSize(p.s, size), 0) +
    tracking * Math.max(0, s.length - 1)

  /** Una línea que no puede desbordar: se trunca con "…". */
  const fit = (s: string, size: number, font: PDFFont, max = CONTENT_W, tracking = 0) => {
    let t = drawable(font, s)
    if (width(t, size, font, tracking) <= max) return t
    while (t && width(`${t}…`, size, font, tracking) > max) t = t.slice(0, -1)
    return `${t.trimEnd()}…`
  }

  /** Hasta `max` líneas, cortando entre palabras; solo lo que no cabe en la última se trunca con "…". */
  const wrap = (s: string, size: number, font: PDFFont, w: number, max: number) => {
    const lines: string[] = []
    let rest = drawable(font, s).trim()
    while (rest && lines.length < max - 1 && width(rest, size, font) > w) {
      let end = rest.length
      while (end > 1 && width(rest.slice(0, end), size, font) > w) end--
      const space = rest.lastIndexOf(' ', end)
      if (space > 0) end = space
      lines.push(rest.slice(0, end).trimEnd())
      rest = rest.slice(end).trimStart()
    }
    return [...lines, fit(rest, size, font, w)]
  }

  const draw = (
    s: string,
    x: number,
    yy: number,
    size: number,
    font = regular,
    color = INK,
    tracking = 0,
  ) => {
    if (tracking) page.pushOperators(setCharacterSpacing(tracking))
    let at = x
    for (const p of byFont(s, font)) {
      page.drawText(p.s, { x: at, y: yy, size, font: p.font, color })
      at += width(p.s, size, p.font, tracking) + tracking
    }
    if (tracking) page.pushOperators(setCharacterSpacing(0))
  }

  const rule = (yy: number, color = RULE, thickness = 0.6, x0 = M.x, x1 = PAGE.w - M.x) =>
    page.drawLine({ start: { x: x0, y: yy }, end: { x: x1, y: yy }, thickness, color })

  const kind = consultation.kind.trim() || 'Informe'
  const brand = design.brand || lh.name
  const style = design.headerStyle

  /** Membrete completo en la primera página; uno discreto en las siguientes. */
  const newPage = () => {
    page = doc.addPage([PAGE.w, PAGE.h])
    const top = PAGE.h - M.top
    if (doc.getPageCount() > 1) {
      y = top - 10
      if (brand) draw(fit(brand.toUpperCase(), 8, bold, CONTENT_W / 2, 1.2), M.x, y, 8, bold, NAVY, 1.2)
      const right = shrink(`${kind} · ${patient.name}`, 9, italic, CONTENT_W / 2 - 12, 6)
      draw(right.text, PAGE.w - M.x - width(right.text, right.size, italic), y, right.size, italic, MUTED)
      y -= 10
      rule(y, NAVY, 1)
      y -= 30
      return
    }
    const rx = PAGE.w - M.x
    const date = longDate(consultation.date)
    const tagline = design.tagline ?? ''
    /** Logo escalado a una altura (con tope de ancho). */
    const logoBox = (h: number, maxW: number) => {
      if (!logo) return { w: 0, h: 0 }
      const w = Math.min((logo.width / logo.height) * h, maxW)
      return { w, h: (w / logo.width) * logo.height }
    }
    /** Nombre del centro en mayúsculas espaciadas, con su lema debajo. */
    const brandBlock = (
      x: number,
      yy: number,
      maxW: number,
      color = NAVY,
      sub = MUTED,
      align: 'left' | 'center' = 'left',
    ) => {
      const at = (s: string, sz: number, font: PDFFont, tr: number) =>
        align === 'center' ? (PAGE.w - width(s, sz, font, tr)) / 2 : x
      if (brand) {
        const b = fit(brand.toUpperCase(), 13.5, regular, maxW, 2)
        draw(b, at(b, 13.5, regular, 2), yy, 13.5, regular, color, 2)
      }
      const second = tagline || lh.specialty
      if (second) {
        const s = fit(tagline ? tagline.toUpperCase() : second, 6.5, regular, maxW, tagline ? 0.8 : 0)
        draw(s, at(s, 6.5, regular, tagline ? 0.8 : 0), yy - 14, 6.5, regular, sub, tagline ? 0.8 : 0)
      }
    }
    const titleW = Math.min(Math.max(width(kind, 22, serif), width(date, 10, italic)), CONTENT_W * 0.42)
    const title = (yy: number, color = NAVY, sub = MUTED, maxW = CONTENT_W * 0.42) => {
      const t = shrink(kind, 22, serif, maxW, 11)
      draw(t.text, rx - width(t.text, t.size, serif), yy, t.size, serif, color)
      const d = fit(date, 10, italic, maxW)
      draw(d, rx - width(d, 10, italic), yy - 17, 10, italic, sub)
    }

    if (style === 'franja') {
      // Franja azul a sangre con el logo claro, el centro en blanco y el examen a la derecha.
      const bandH = 96
      page.drawRectangle({ x: 0, y: PAGE.h - bandH, width: PAGE.w, height: bandH, color: NAVY })
      page.drawRectangle({ x: 0, y: PAGE.h - bandH - 2, width: PAGE.w, height: 2, color: ACCENT })
      const mid = PAGE.h - bandH / 2
      const lb = logoBox(64, 120)
      if (logo) page.drawImage(logo, { x: M.x, y: mid - lb.h / 2, width: lb.w, height: lb.h })
      const bx = M.x + (lb.w ? lb.w + 16 : 0)
      brandBlock(bx, mid + 1, rx - titleW - 24 - bx, WHITE, ACCENT_LIGHT)
      title(mid + 3, WHITE, ACCENT_LIGHT)
      y = PAGE.h - bandH - 34
      return
    }

    if (style === 'centrado') {
      // Logo al centro, el centro debajo y una línea; luego el examen y la fecha.
      const lb = logoBox(48, 140)
      if (logo) page.drawImage(logo, { x: (PAGE.w - lb.w) / 2, y: top - lb.h, width: lb.w, height: lb.h })
      let yy = top - lb.h - (logo ? 20 : 14)
      brandBlock(M.x, yy, CONTENT_W, NAVY, MUTED, 'center')
      yy -= tagline || lh.specialty ? 26 : 14
      rule(yy, NAVY, 1.2)
      rule(yy - 3, ACCENT, 0.8)
      yy -= 28
      const t = shrink(kind, 20, serif, CONTENT_W * 0.6, 11)
      draw(t.text, M.x, yy, t.size, serif, NAVY)
      const d = fit(date, 10, italic, CONTENT_W * 0.38)
      draw(d, rx - width(d, 10, italic), yy, 10, italic, MUTED)
      y = yy - 20
      return
    }

    // Claro: logo y centro a la izquierda, examen a la derecha, doble línea debajo.
    const lb = logoBox(52, 130)
    if (logo) page.drawImage(logo, { x: M.x, y: top - lb.h, width: lb.w, height: lb.h })
    const bx = M.x + (lb.w ? lb.w + 14 : 0)
    const bh = Math.max(lb.h, 40)
    brandBlock(bx, top - bh / 2 + 1, rx - titleW - 24 - bx)
    title(top - bh / 2 + 3)
    y = top - bh - 12
    rule(y, NAVY, 1.6)
    rule(y - 3.2, ACCENT, 1)
    y -= 20
  }

  /** Rótulo de una foto: hasta dos líneas y nunca con "…"; si no cabe, se achica la letra. */
  const caption = (label: string, w: number) => {
    let size = 9
    let lines = wrap(label, size, italic, w, 3)
    while (lines.length > 2 && size > 4) lines = wrap(label, (size -= 0.5), italic, w, 3)
    return { size, lines }
  }

  const ensure = (h: number) => {
    if (y - h < M.bottom) newPage()
  }

  /** Letra más chica (hasta `min`) para que un título entre en una línea sin cortarse. */
  const shrink = (s: string, size: number, font: PDFFont, max: number, min: number) => {
    const t = drawable(font, s)
    let at = size
    while (at > min && width(t, at, font) > max) at -= 0.5
    return { size: at, text: fit(t, at, font, max) }
  }

  /** Título de sección: serif navy y una línea fina hasta el margen. Si es largo, sigue abajo. */
  const section = (title: string) => {
    const lines = wrap(title, 12.5, serif, CONTENT_W * 0.9, 5)
    ensure(42 + (lines.length - 1) * 16)
    lines.forEach((t, i) => draw(t, M.x, y - i * 16, 12.5, serif, NAVY))
    y -= (lines.length - 1) * 16
    rule(y + 3.5, RULE, 0.6, M.x + width(lines[lines.length - 1], 12.5, serif) + 10)
    y -= 20
  }

  newPage()

  // Ficha del paciente: tabla con líneas horizontales, rótulo pequeño sobre cada dato.
  const age = patient.birthDate
    ? `${ageOn(patient.birthDate, new Date(`${consultation.date.slice(0, 10)}T12:00:00`))} años`
    : '—'
  const reason = consultation.reason?.trim()
  const rows: [string, string, number][][] = [
    [
      ['Paciente', patient.name, 0.5],
      [labels.run, formatRun(patient.runBody), 0.27],
      ['Edad', age, 0.23],
    ],
    [
      ['Tipo de estudio', kind, 0.5],
      ['Médico tratante', lh.name || '—', 0.5],
    ],
    ...(reason ? [[[labels.reason, reason, 1]] as [string, string, number][]] : []),
  ]
  const rowH = 34
  const lineH = 13
  for (const row of rows) {
    let x = M.x
    let extra = 0
    for (const [label, value, frac] of row) {
      const w = CONTENT_W * frac - 12
      draw(fit(label, 9, italic, w), x, y - 12, 9, italic, MUTED)
      // Los datos van completos: si uno es largo, sigue en la línea de abajo.
      const lines = wrap(value, 10.5, regular, w, 3)
      lines.forEach((l, i) => draw(l, x, y - 26 - i * lineH, 10.5, regular, INK))
      extra = Math.max(extra, (lines.length - 1) * lineH)
      x += CONTENT_W * frac
    }
    y -= rowH + extra
    if (row !== rows[rows.length - 1]) rule(y)
  }
  rule(y, NAVY, 0.8)
  y -= 28

  // Fotos: hasta cuatro por fila, centradas, con su rótulo en cursiva debajo (hasta dos líneas).
  if (input.photos.length > 0) {
    section('Imágenes')
    const perRow = input.photos.length <= 2 ? 2 : input.photos.length === 3 ? 3 : 4
    const gap = 10
    const cellW = (CONTENT_W - gap * (perRow - 1)) / perRow
    const maxH = perRow === 2 ? 150 : perRow === 3 ? 124 : 94
    const images: { img: PDFImage; label?: string }[] = []
    for (const p of input.photos) {
      const img = p.format === 'png' ? await doc.embedPng(p.bytes) : await doc.embedJpg(p.bytes)
      images.push({ img, label: p.label })
    }
    for (let i = 0; i < images.length; i += perRow) {
      const row = images.slice(i, i + perRow).map(({ img, label }) => {
        const scale = Math.min(cellW / img.width, maxH / img.height)
        return { img, label, w: img.width * scale, h: img.height * scale }
      })
      const imgH = Math.max(...row.map((r) => r.h))
      // Con rótulos, la fila siempre guarda el alto de dos líneas: un título largo no mueve nada.
      const rowHeight = imgH + (row.some((r) => r.label) ? 15 + CAPTION_LEAD : 0)
      ensure(rowHeight + 6)
      // Una fila incompleta queda centrada.
      const used = row.length * cellW + (row.length - 1) * gap
      const x0 = M.x + (CONTENT_W - used) / 2
      row.forEach((r, j) => {
        const cx = x0 + j * (cellW + gap)
        page.drawImage(r.img, {
          x: cx + (cellW - r.w) / 2,
          y: y - imgH + (imgH - r.h) / 2,
          width: r.w,
          height: r.h,
        })
        if (r.label) {
          const { size, lines } = caption(r.label, cellW)
          lines.forEach((t, k) => {
            const tx = cx + (cellW - width(t, size, italic)) / 2
            draw(t, tx, y - imgH - 11 - k * CAPTION_LEAD, size, italic, MUTED)
          })
        }
      })
      y -= rowHeight + 12
    }
    y -= 10
  }

  // Texto del informe con su formato (#68): subtítulos, negrita, cursiva, subrayado, listas, sangría.
  const blocks = parseReport((consultation.report ?? '').trim()).map((b) => ({
    ...b,
    runs: b.runs.map((r) => ({ ...r, text: drawable(bodyFont(r), r.text.replace(/\n/g, ' ')) })),
  }))
  const numbers = listNumbers(blocks)
  const { size, lead } = BODY
  const measure = (s: string, r: Run) => width(s, size, bodyFont(r))
  const INDENT = 22
  const isBlank = (b: (typeof blocks)[number]) => b.type === 'p' && b.runs.length === 0
  if (blocks[0]?.type !== 'h') section('Descripción')

  const paragraph = (runs: Run[], x: number) => {
    for (const line of layoutRuns(runs, PAGE.w - M.x - x, measure)) {
      ensure(lead)
      for (const seg of line) {
        const font = bodyFont(seg)
        draw(seg.text, x + seg.x, y, size, font)
        if (seg.u && seg.text.trim())
          page.drawLine({
            start: { x: x + seg.x, y: y - 1.6 },
            end: { x: x + seg.x + seg.w, y: y - 1.6 },
            thickness: 0.6,
            color: INK,
          })
      }
      y -= lead
    }
  }

  for (const [i, b] of blocks.entries()) {
    if (isBlank(b)) {
      if (!isBlank(blocks[i - 1])) y -= lead * 0.5
    } else if (b.type === 'h') {
      if (i > 0) y -= isBlank(blocks[i - 1]) ? 8 : lead * 0.5 + 8
      // La sección no se separa de sus primeras líneas (nada de títulos huérfanos al pie).
      let n = 0
      for (let j = i + 1; j < blocks.length && !isBlank(blocks[j]) && blocks[j].type !== 'h'; j++) n++
      // La última sección se lleva la firma consigo: la firma nunca queda sola en una página.
      const last = !blocks.slice(i + 1).some((x) => x.type === 'h')
      ensure(26 + Math.min(n, 6) * lead + (last && n <= 6 ? SIGN_H : 0))
      section(b.runs.map((r) => r.text).join(''))
    } else if (b.type === 'p') {
      paragraph(b.runs, M.x + b.indent * INDENT)
    } else {
      ensure(lead)
      const x = M.x + b.level * INDENT
      const marker = b.type === 'ol' ? `${numbers[i]}.` : '•'
      draw(marker, x + 4, y, size, bold, NAVY)
      paragraph(b.runs, x + INDENT)
      y -= 2
    }
  }

  // Firma: a la derecha, con espacio para firmar sobre la línea.
  const signW = 200
  ensure(SIGN_H)
  y -= SIGN_GAP
  const sx = PAGE.w - M.x - signW
  if (signature) {
    // La firma escaneada queda centrada y apoyada sobre la línea, como firmada a mano.
    const scale = Math.min(170 / signature.width, (SIGN_GAP - 6) / signature.height)
    const w = signature.width * scale
    const h = signature.height * scale
    page.drawImage(signature, { x: sx + (signW - w) / 2, y: y - 4, width: w, height: h })
  }
  rule(y, INK, 0.5, sx, sx + signW)
  y -= 14
  const center = (s: string, sz: number, font: PDFFont, color = INK) =>
    draw(s, sx + (signW - width(s, sz, font)) / 2, y, sz, font, color)
  center(fit(lh.name || '', 10, bold, signW + 40), 10, bold)
  if (lh.specialty) {
    y -= 12.5
    center(fit(lh.specialty, 8.5, regular, signW + 40), 8.5, regular, MUTED)
  }

  // Pie en cada página: franja azul con el centro y el contacto, y número de página.
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    page = p
    page.drawRectangle({ x: 0, y: 0, width: PAGE.w, height: FOOTER_H, color: NAVY })
    page.drawRectangle({ x: 0, y: FOOTER_H, width: PAGE.w, height: 2, color: ACCENT })
    const fy = FOOTER_H / 2 - 3
    let left = 0
    if (design.brand) {
      const b = fit(design.brand.toUpperCase(), 7.5, bold, CONTENT_W * 0.4, 1.4)
      draw(b, M.x, fy, 7.5, bold, WHITE, 1.4)
      left = width(b, 7.5, bold, 1.4) + 24
    }
    if (lh.contact) {
      const c = fit(lh.contact, 8, regular, CONTENT_W - left)
      const cx = design.brand ? PAGE.w - M.x - width(c, 8) : (PAGE.w - width(c, 8)) / 2
      draw(c, cx, fy, 8, regular, ACCENT_LIGHT)
    }
    if (pages.length > 1) {
      const num = `Página ${i + 1} de ${pages.length}`
      draw(num, PAGE.w - M.x - width(num, 8), FOOTER_H + 14, 8, regular, MUTED)
    }
  })

  if (missing.size) input.onMissing?.([...missing])
  return doc.save()
}
