import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import type { Consultation } from '../domain/consultation'
import type { Letterhead } from '../domain/letterhead'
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
  patient: Pick<Patient, 'name' | 'runBody' | 'birthDate'>
  consultation: Pick<Consultation, 'date' | 'kind' | 'report'>
  photos: PdfPhoto[]
}

// Tamaño carta (el que usan los informes de la consulta) en puntos, y márgenes.
const PAGE = { w: 612, h: 792 }
const M = { x: 54, top: 50, bottom: 64 }
const CONTENT_W = PAGE.w - M.x * 2

// Colores de docs/DISENO.md: --navy, --text, --muted, --border y un fondo muy suave.
const hex = (h: string) =>
  rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const NAVY = hex('#12436B')
const INK = hex('#16283A')
const MUTED = hex('#53647A')
const RULE = hex('#DCE3EA')
const SOFT = hex('#F4F7FA')

const BODY = { size: 10.5, lead: 15.5 }

/** AAAA-MM-DD → DD-MM-AAAA */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return d && m && y ? `${d}-${m}-${y}` : iso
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
  const { letterhead: lh, patient, consultation } = input
  doc.setTitle(drawable(regular, `Informe ${consultation.kind} - ${patient.name}`))
  doc.setCreator('SisMed')

  let page!: PDFPage
  let y = 0

  const width = (s: string, size: number, font = regular) => font.widthOfTextAtSize(s, size)

  /** Una línea que no puede desbordar: se trunca con "…". */
  const fit = (s: string, size: number, font: PDFFont, max = CONTENT_W) => {
    let t = drawable(font, s)
    if (width(t, size, font) <= max) return t
    while (t && width(`${t}…`, size, font) > max) t = t.slice(0, -1)
    return `${t.trimEnd()}…`
  }

  const draw = (s: string, x: number, yy: number, size: number, font = regular, color = INK) =>
    page.drawText(s, { x, y: yy, size, font, color })

  const rule = (yy: number, color = RULE, thickness = 0.75, x0 = M.x, x1 = PAGE.w - M.x) =>
    page.drawLine({ start: { x: x0, y: yy }, end: { x: x1, y: yy }, thickness, color })

  /** Membrete: nombre del médico y especialidad, con una línea navy debajo. */
  const newPage = () => {
    page = doc.addPage([PAGE.w, PAGE.h])
    y = PAGE.h - M.top
    const name = lh.name || 'Informe médico'
    y -= 18
    draw(fit(name, 18, bold), M.x, y, 18, bold, NAVY)
    if (lh.specialty) {
      y -= 15
      draw(fit(lh.specialty, 10, regular), M.x, y, 10, regular, MUTED)
    }
    y -= 12
    rule(y, NAVY, 1.5)
    y -= 26
  }

  const ensure = (h: number) => {
    if (y - h < M.bottom) newPage()
  }

  /** Título de sección: texto pequeño en mayúsculas, navy, con una línea fina. */
  const section = (title: string) => {
    ensure(40)
    const t = fit(title.toUpperCase(), 9, bold)
    draw(t, M.x, y, 9, bold, NAVY)
    rule(y - 5)
    y -= 21
  }

  newPage()

  // Título del documento.
  const title = fit(`Informe de ${consultation.kind.toLowerCase()}`.toUpperCase(), 13, bold)
  draw(title, M.x, y, 13, bold, INK)
  y -= 20

  // Ficha del paciente: rótulo pequeño arriba, dato abajo, en una caja suave.
  const age = patient.birthDate
    ? `${ageOn(patient.birthDate, new Date(`${consultation.date.slice(0, 10)}T12:00:00`))} años`
    : '—'
  const cells: [string, string, number][] = [
    ['Paciente', patient.name, 0.46],
    ['RUN', formatRun(patient.runBody), 0.2],
    ['Edad', age, 0.14],
    ['Fecha', dayLabel(consultation.date), 0.2],
  ]
  const second: [string, string, number][] = [
    ['Tipo de estudio', consultation.kind, 0.46],
    ['Médico tratante', lh.name || '—', 0.54],
  ]
  const pad = 12
  const rowH = 34
  const boxH = rowH * 2 + pad
  page.drawRectangle({
    x: M.x,
    y: y - boxH,
    width: CONTENT_W,
    height: boxH,
    color: SOFT,
    borderColor: RULE,
    borderWidth: 0.75,
  })
  const drawCells = (row: [string, string, number][], top: number) => {
    let x = M.x + pad
    const inner = CONTENT_W - pad * 2
    for (const [label, value, frac] of row) {
      const w = inner * frac - 10
      draw(fit(label.toUpperCase(), 7.5, bold, w), x, top - 12, 7.5, bold, MUTED)
      draw(fit(value, 10.5, regular, w), x, top - 26, 10.5, regular, INK)
      x += inner * frac
    }
  }
  drawCells(cells, y - pad / 2)
  drawCells(second, y - pad / 2 - rowH)
  y -= boxH + 26

  // Fotos: hasta cuatro por fila, centradas, con su rótulo debajo.
  if (input.photos.length > 0) {
    section('Imágenes')
    const perRow = input.photos.length <= 2 ? 2 : input.photos.length === 3 ? 3 : 4
    const gap = 10
    const cellW = (CONTENT_W - gap * (perRow - 1)) / perRow
    const maxH = perRow === 2 ? 180 : perRow === 3 ? 140 : 108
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
          const t = fit(r.label, 8.5, regular, cellW)
          draw(t, cx + (cellW - width(t, 8.5)) / 2, y - imgH - 11, 8.5, regular, MUTED)
        }
      })
      y -= rowHeight + 12
    }
    y -= 8
  }

  // Texto del informe, con su estructura (secciones, rótulos, listas).
  const blocks = parseReport(drawable(regular, (consultation.report ?? '').trim()))
  const { size, lead } = BODY
  const measure = (s: string) => width(s, size)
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
      if (i > 0) y -= blocks[i - 1].type === 'blank' ? 6 : lead * 0.5 + 6
      // La sección no se separa de sus primeras líneas (nada de títulos huérfanos al pie).
      let n = b.rest ? 1 : 0
      for (
        let j = i + 1;
        j < blocks.length && blocks[j].type !== 'blank' && blocks[j].type !== 'heading';
        j++
      )
        n++
      ensure(30 + Math.min(n, 6) * lead)
      section(b.text)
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
      draw(b.marker, M.x + 6, y, size, regular, MUTED)
      paragraph(b.text, M.x + 24)
      y -= 2
    } else {
      paragraph(b.text, M.x)
    }
  }

  // Firma: espacio para firmar, línea, nombre y especialidad, centrado bajo el texto.
  const signW = 210
  ensure(110)
  y -= 64
  const sx = (PAGE.w - signW) / 2
  rule(y, INK, 0.6, sx, sx + signW)
  y -= 14
  const signer = fit(lh.name || '', 10.5, bold, signW + 60)
  draw(signer, (PAGE.w - width(signer, 10.5, bold)) / 2, y, 10.5, bold)
  if (lh.specialty) {
    y -= 13
    const sp = fit(lh.specialty, 9, regular, signW + 60)
    draw(sp, (PAGE.w - width(sp, 9)) / 2, y, 9, regular, MUTED)
  }

  // Pie en cada página: datos de contacto y número de página.
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    page = p
    const fy = 34
    rule(fy + 14)
    const num = pages.length > 1 ? `${i + 1} / ${pages.length}` : ''
    const numW = num ? width(num, 8.5) : 0
    if (lh.contact) {
      const c = fit(lh.contact, 8.5, regular, CONTENT_W - numW * 2 - 24)
      draw(c, (PAGE.w - width(c, 8.5)) / 2, fy, 8.5, regular, MUTED)
    }
    if (num) draw(num, PAGE.w - M.x - numW, fy, 8.5, regular, MUTED)
  })

  return doc.save()
}
