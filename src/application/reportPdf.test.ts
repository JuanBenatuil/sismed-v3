import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { EMPTY_LETTERHEAD } from '../domain/letterhead'
import { cleanDesign } from '../domain/pdfDesign'
import { buildReportPdf, parseReport, wrapText, type ReportPdfInput } from './reportPdf'

// PNG de 1×1 px generado a mano (no es una foto real).
const PIXEL = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
)

const base: ReportPdfInput = {
  letterhead: { name: 'Dra. Prueba Ficticia', specialty: 'Otorrinolaringología', contact: 'Consulta 123' },
  patient: { name: 'Paciente de Prueba Ñúñez', runBody: 11111111 },
  consultation: { date: '2026-12-19', kind: 'Nasofibroscopía', report: 'Fosas nasales permeables.' },
  photos: [],
}

async function pages(bytes: Uint8Array) {
  return (await PDFDocument.load(bytes)).getPageCount()
}

describe('wrapText', () => {
  const measure = (s: string) => s.length
  it('corta por palabras y respeta saltos de línea', () => {
    expect(wrapText('uno dos tres\ncuatro', 7, measure)).toEqual(['uno dos', 'tres', 'cuatro'])
  })
  it('corta una palabra más larga que la línea', () => {
    expect(wrapText('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij'])
  })
})

describe('parseReport', () => {
  it('reconoce secciones, rótulos y listas del texto plano', () => {
    const blocks = parseReport(
      'Nariz: permeable.\nSubglotis sin lesiones.\n\nCONCLUSIÓN : estudio normal\nSUGERENCIAS:\n1. Control.\n2) Fonoterapia.',
    )
    expect(blocks).toEqual([
      { type: 'labeled', label: 'Nariz', text: 'permeable.' },
      { type: 'text', text: 'Subglotis sin lesiones.' },
      { type: 'blank' },
      { type: 'heading', text: 'CONCLUSIÓN', rest: 'estudio normal' },
      { type: 'heading', text: 'SUGERENCIAS', rest: '' },
      { type: 'item', marker: '1.', text: 'Control.' },
      { type: 'item', marker: '2)', text: 'Fonoterapia.' },
    ])
  })
  it('no confunde una frase con dos puntos con un rótulo', () => {
    expect(parseReport('Se indica lo siguiente al paciente hoy: reposo')[0].type).toBe('text')
  })
})

describe('buildReportPdf', () => {
  it('genera un PDF de una página', async () => {
    const bytes = await buildReportPdf(base)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(await pages(bytes)).toBe(1)
  })

  it('arma los tres encabezados, con y sin logo, y el diseño básico', async () => {
    const logo = `data:image/png;base64,${btoa(String.fromCharCode(...PIXEL))}`
    expect(await pages(await buildReportPdf(base))).toBe(1)
    for (const headerStyle of ['claro', 'franja', 'centrado'] as const) {
      for (const withLogo of [false, true]) {
        const design = cleanDesign({
          id: 'x',
          name: 'Prueba',
          headerStyle,
          brand: 'Centro Ficticio',
          tagline: 'Lema de prueba',
          colors: { primary: '#223344', accent: '#88CCCC', onPrimary: '#EEFFFF' },
          ...(withLogo ? { logo } : {}),
        })!
        expect(await pages(await buildReportPdf({ ...base, design }))).toBe(1)
      }
    }
  })

  it('usa tamaño carta', async () => {
    const doc = await PDFDocument.load(await buildReportPdf(base))
    expect(doc.getPage(0).getSize()).toEqual({ width: 612, height: 792 })
  })

  it('pasa a otra página cuando el texto es largo', async () => {
    const report = Array.from({ length: 120 }, (_, i) => `Línea ${i} del informe.`).join('\n')
    const bytes = await buildReportPdf({ ...base, consultation: { ...base.consultation, report } })
    expect(await pages(bytes)).toBeGreaterThan(1)
  })

  it('incluye fotos y no falla con membrete vacío, emojis ni textos muy largos', async () => {
    const bytes = await buildReportPdf({
      ...base,
      letterhead: EMPTY_LETTERHEAD,
      patient: { ...base.patient, name: 'N'.repeat(300) },
      consultation: { ...base.consultation, report: 'Todo bien 👍 “comillas” — guion' },
      photos: [
        { bytes: PIXEL, format: 'png', label: 'Fosa derecha' },
        { bytes: PIXEL, format: 'png', label: 'x'.repeat(200) },
        { bytes: PIXEL, format: 'png' },
      ],
    })
    expect(await pages(bytes)).toBeGreaterThanOrEqual(1)
  })

  it('pone la firma sobre la línea, el motivo y los rótulos del diseño (#57, #58)', async () => {
    const signature = `data:image/png;base64,${btoa(String.fromCharCode(...PIXEL))}`
    const design = cleanDesign({ id: 'd', labels: { run: 'Historia', reason: 'Comentario' } })!
    const bytes = await buildReportPdf({
      ...base,
      design,
      signature,
      consultation: { ...base.consultation, reason: 'Disfonía de 1 año '.repeat(10) },
    })
    expect(await pages(bytes)).toBe(1)
    // Una firma dañada no rompe el PDF: se omite.
    const broken = await buildReportPdf({ ...base, signature: 'data:image/png;base64,AAAA' })
    expect(await pages(broken)).toBe(1)
  })
})
