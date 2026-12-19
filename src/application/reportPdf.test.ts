import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { EMPTY_LETTERHEAD } from '../domain/letterhead'
import { buildReportPdf, wrapText, type ReportPdfInput } from './reportPdf'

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

describe('buildReportPdf', () => {
  it('genera un PDF de una página', async () => {
    const bytes = await buildReportPdf(base)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(await pages(bytes)).toBe(1)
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
})
