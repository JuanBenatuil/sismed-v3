import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import type { Consultation } from '../domain/consultation'
import type { Letterhead } from '../domain/letterhead'
import type { Patient } from '../domain/patient'
import { formatRun } from '../domain/run'

/** Imagen lista para el PDF (JPEG o PNG). */
export interface PdfPhoto {
  bytes: Uint8Array
  format: 'jpg' | 'png'
  label?: string
}

export interface ReportPdfInput {
  letterhead: Letterhead
  patient: Pick<Patient, 'name' | 'runBody'>
  consultation: Pick<Consultation, 'date' | 'kind' | 'report'>
  photos: PdfPhoto[]
}

// A4 en puntos y márgenes.
const PAGE = { w: 595.28, h: 841.89 }
const M = { x: 56, top: 56, bottom: 56 }
const CONTENT_W = PAGE.w - M.x * 2
const INK = rgb(0.1, 0.13, 0.2)
const MUTED = rgb(0.38, 0.42, 0.5)
const NAVY = rgb(0.09, 0.2, 0.4)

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

/** Corta un párrafo en líneas que caben en `width`. Corta palabras más largas que la línea. */
export function wrapText(text: string, width: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word
      if (measure(candidate) <= width) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      line = ''
      let rest = word
      while (measure(rest) > width) {
        let i = rest.length - 1
        while (i > 1 && measure(rest.slice(0, i)) > width) i--
        lines.push(rest.slice(0, i))
        rest = rest.slice(i)
      }
      line = rest
    }
    lines.push(line)
  }
  return lines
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

  const text = (s: string, x: number, size: number, font = regular, color = INK) =>
    page.drawText(drawable(font, s), { x, y, size, font, color })

  /** Una línea que no puede desbordar: se trunca con "…". */
  const fitLine = (s: string, size: number, font: PDFFont, width = CONTENT_W) => {
    let t = drawable(font, s)
    if (font.widthOfTextAtSize(t, size) <= width) return t
    while (t && font.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1)
    return `${t.trimEnd()}…`
  }

  const newPage = () => {
    page = doc.addPage([PAGE.w, PAGE.h])
    y = PAGE.h - M.top
    // Membrete en cada página.
    const name = lh.name || 'Informe médico'
    y -= 14
    page.drawText(fitLine(name, 14, bold), { x: M.x, y, size: 14, font: bold, color: NAVY })
    for (const line of [lh.specialty, lh.contact].filter(Boolean)) {
      y -= 13
      page.drawText(fitLine(line, 9.5, regular), { x: M.x, y, size: 9.5, font: regular, color: MUTED })
    }
    y -= 10
    page.drawLine({
      start: { x: M.x, y },
      end: { x: PAGE.w - M.x, y },
      thickness: 0.75,
      color: NAVY,
    })
    y -= 22
  }

  const ensure = (h: number) => {
    if (y - h < M.bottom) newPage()
  }

  newPage()

  // Datos del paciente.
  y -= 4
  page.drawText(fitLine(`Informe de ${consultation.kind.toLowerCase()}`, 13, bold), {
    x: M.x,
    y,
    size: 13,
    font: bold,
    color: INK,
  })
  y -= 20
  const rows: [string, string][] = [
    ['Paciente', patient.name],
    ['RUN', formatRun(patient.runBody)],
    ['Fecha', dayLabel(consultation.date)],
  ]
  for (const [k, v] of rows) {
    text(k, M.x, 10, regular, MUTED)
    page.drawText(fitLine(v, 10, regular, CONTENT_W - 70), {
      x: M.x + 70,
      y,
      size: 10,
      font: regular,
      color: INK,
    })
    y -= 15
  }
  y -= 12

  // Texto del informe.
  const size = 10.5
  const lead = 15
  const body = (consultation.report ?? '').trim()
  for (const line of wrapText(drawable(regular, body), CONTENT_W, (s) =>
    regular.widthOfTextAtSize(s, size),
  )) {
    ensure(lead)
    text(line, M.x, size)
    y -= lead
  }

  // Fotos: dos por fila, con su rótulo.
  if (input.photos.length > 0) {
    y -= 10
    const gap = 16
    const cellW = (CONTENT_W - gap) / 2
    const maxH = 190
    const images: { img: PDFImage; label?: string }[] = []
    for (const p of input.photos) {
      const img = p.format === 'png' ? await doc.embedPng(p.bytes) : await doc.embedJpg(p.bytes)
      images.push({ img, label: p.label })
    }
    for (let i = 0; i < images.length; i += 2) {
      const row = images.slice(i, i + 2).map(({ img, label }) => {
        const scale = Math.min(cellW / img.width, maxH / img.height)
        return { img, label, w: img.width * scale, h: img.height * scale }
      })
      const rowH = Math.max(...row.map((r) => r.h)) + (row.some((r) => r.label) ? 16 : 0)
      ensure(rowH + 8)
      row.forEach((r, j) => {
        const x = M.x + j * (cellW + gap) + (cellW - r.w) / 2
        page.drawImage(r.img, { x, y: y - r.h, width: r.w, height: r.h })
        if (r.label) {
          const t = fitLine(r.label, 9, regular, cellW)
          const tw = regular.widthOfTextAtSize(t, 9)
          page.drawText(t, {
            x: M.x + j * (cellW + gap) + (cellW - tw) / 2,
            y: y - r.h - 12,
            size: 9,
            font: regular,
            color: MUTED,
          })
        }
      })
      y -= rowH + 12
    }
  }

  // Pie: número de página.
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    const t = `Página ${i + 1} de ${pages.length}`
    const w = regular.widthOfTextAtSize(t, 8.5)
    p.drawText(t, { x: PAGE.w - M.x - w, y: M.bottom / 2, size: 8.5, font: regular, color: MUTED })
  })

  return doc.save()
}
