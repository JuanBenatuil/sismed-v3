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

const MONTHS =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ')

/** AAAA-MM-DD → "18 de diciembre de 2026" */
function longDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return y && m && d ? `${d} de ${MONTHS[m - 1]} de ${y}` : iso
}

/** Quita caracteres que la fuente estándar no puede dibujar (emojis, etc.). */
function drawable(font: PDFFont, text: string): string {
  const ok = new Set(font.getCharacterSet())
  return Array.from(text.replace(/\r\n?/g, '\n').replace(/\t/g, '    '))
    .map((ch) => (ch === '\n' || ok.has(ch.codePointAt(0)!) ? ch : ''))
    .join('')
}

/**
 * Corta un párrafo en líneas que caben en `width`. Corta palabras más largas que la línea.
 * `firstWidth` permite que la primera línea sea más corta (cuando empieza con un rótulo).
 */
export function wrapText(
  text: string,
  width: number,
  measure: (s: string) => number,
  firstWidth = width,
): string[] {
  const lines: string[] = []
  const max = () => (lines.length === 0 ? firstWidth : width)
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word
      if (measure(candidate) <= max()) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      line = ''
      let rest = word
      while (measure(rest) > max()) {
        let i = rest.length - 1
        while (i > 1 && measure(rest.slice(0, i)) > max()) i--
        lines.push(rest.slice(0, i))
        rest = rest.slice(i)
      }
      line = rest
    }
    lines.push(line)
  }
  return lines
}

/** Un trozo del informe ya interpretado. */
export type ReportBlock =
  | { type: 'heading'; text: string; rest: string }
  | { type: 'labeled'; label: string; text: string }
  | { type: 'item'; marker: string; text: string }
  | { type: 'text'; text: string }
  | { type: 'blank' }

/**
 * Lee el texto plano del informe y reconoce su estructura habitual, sin exigir formato:
 * - "CONCLUSIÓN: …" o "SUGERENCIAS" (rótulo en mayúsculas) → título de sección.
 * - "Nariz: …" (rótulo corto con dos puntos) → rótulo en negrita.
 * - "1. …", "2) …", "- …" → ítem de lista con sangría.
 */
export function parseReport(text: string): ReportBlock[] {
  const blocks: ReportBlock[] = []
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) {
      if (blocks.length && blocks[blocks.length - 1].type !== 'blank') blocks.push({ type: 'blank' })
      continue
    }
    const heading = /^([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ ]{2,40}?)\s*(?:[:.]\s*(.*))?$/u.exec(line)
    if (heading) {
      blocks.push({ type: 'heading', text: heading[1].trim(), rest: (heading[2] ?? '').trim() })
      continue
    }
    const item = /^(\d{1,2}[.)]|[-•*])\s+(.*)$/u.exec(line)
    if (item) {
      blocks.push({ type: 'item', marker: item[1] === '*' ? '•' : item[1], text: item[2] })
      continue
    }
    const labeled = /^([^:]{2,30}?)\s*:\s*(.*)$/u.exec(line)
    if (labeled && labeled[1].split(' ').length <= 4) {
      blocks.push({ type: 'labeled', label: labeled[1], text: labeled[2] })
      continue
    }
    blocks.push({ type: 'text', text: line })
  }
  while (blocks.length && blocks[blocks.length - 1].type === 'blank') blocks.pop()
  return blocks
}

/** Arma el PDF del informe en el navegador (ADR 0005, ADR 0010). */
export async function buildReportPdf(input: ReportPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const serif = await doc.embedFont(StandardFonts.TimesRomanBold)
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic)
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
    font.widthOfTextAtSize(s, size) + tracking * Math.max(0, s.length - 1)

  /** Una línea que no puede desbordar: se trunca con "…". */
  const fit = (s: string, size: number, font: PDFFont, max = CONTENT_W, tracking = 0) => {
    let t = drawable(font, s)
    if (width(t, size, font, tracking) <= max) return t
    while (t && width(`${t}…`, size, font, tracking) > max) t = t.slice(0, -1)
    return `${t.trimEnd()}…`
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
    page.drawText(s, { x, y: yy, size, font, color })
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
      const right = fit(`${kind} · ${patient.name}`, 9, italic, CONTENT_W / 2 - 12)
      draw(right, PAGE.w - M.x - width(right, 9, italic), y, 9, italic, MUTED)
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
      const t = fit(kind, 22, serif, maxW)
      draw(t, rx - width(t, 22, serif), yy, 22, serif, color)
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
      const t = fit(kind, 20, serif, CONTENT_W * 0.6)
      draw(t, M.x, yy, 20, serif, NAVY)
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

  const ensure = (h: number) => {
    if (y - h < M.bottom) newPage()
  }

  /** Título de sección: serif navy y una línea fina hasta el margen. */
  const section = (title: string) => {
    ensure(42)
    const t = fit(title, 12.5, serif, CONTENT_W * 0.7)
    draw(t, M.x, y, 12.5, serif, NAVY)
    rule(y + 3.5, RULE, 0.6, M.x + width(t, 12.5, serif) + 10)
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
  for (const row of rows) {
    let x = M.x
    for (const [label, value, frac] of row) {
      const w = CONTENT_W * frac - 12
      draw(fit(label, 9, italic, w), x, y - 12, 9, italic, MUTED)
      draw(fit(value, 10.5, regular, w), x, y - 26, 10.5, regular, INK)
      x += CONTENT_W * frac
    }
    y -= rowH
    if (row !== rows[rows.length - 1]) rule(y)
  }
  rule(y, NAVY, 0.8)
  y -= 28

  // Fotos: hasta cuatro por fila, centradas, con su rótulo en cursiva debajo.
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
      const rowHeight = imgH + (row.some((r) => r.label) ? 15 : 0)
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
          const t = fit(r.label, 9, italic, cellW)
          draw(t, cx + (cellW - width(t, 9, italic)) / 2, y - imgH - 11, 9, italic, MUTED)
        }
      })
      y -= rowHeight + 12
    }
    y -= 10
  }

  // Texto del informe, con su estructura (secciones, rótulos, listas).
  const blocks = parseReport(drawable(regular, (consultation.report ?? '').trim()))
  const { size, lead } = BODY
  const measure = (s: string) => width(s, size)
  const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()
  if (blocks[0]?.type !== 'heading') section('Descripción')

  const paragraph = (text: string, x: number, firstX = x) => {
    const lines = wrapText(text, PAGE.w - M.x - x, measure, PAGE.w - M.x - firstX)
    lines.forEach((line, i) => {
      ensure(lead)
      draw(line, i === 0 ? firstX : x, y, size)
      y -= lead
    })
  }

  for (const [i, b] of blocks.entries()) {
    if (b.type === 'blank') {
      y -= lead * 0.5
    } else if (b.type === 'heading') {
      if (i > 0) y -= blocks[i - 1].type === 'blank' ? 8 : lead * 0.5 + 8
      // La sección no se separa de sus primeras líneas (nada de títulos huérfanos al pie).
      let n = b.rest ? 1 : 0
      for (
        let j = i + 1;
        j < blocks.length && blocks[j].type !== 'blank' && blocks[j].type !== 'heading';
        j++
      )
        n++
      // La última sección se lleva la firma consigo: la firma nunca queda sola en una página.
      const last = !blocks.slice(i + 1).some((x) => x.type === 'heading')
      ensure(26 + Math.min(n, 6) * lead + (last && n <= 6 ? SIGN_H : 0))
      section(titleCase(b.text))
      if (b.rest) paragraph(b.rest, M.x)
    } else if (b.type === 'labeled') {
      ensure(lead)
      const label = fit(`${b.label}:`, size, bold, CONTENT_W / 2)
      draw(label, M.x, y, size, bold)
      const after = M.x + width(label, size, bold) + 4
      if (b.text) paragraph(b.text, M.x, after)
      else y -= lead
    } else if (b.type === 'item') {
      ensure(lead)
      draw(b.marker, M.x + 4, y, size, bold, NAVY)
      paragraph(b.text, M.x + 22)
      y -= 2
    } else {
      paragraph(b.text, M.x)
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

  return doc.save()
}
