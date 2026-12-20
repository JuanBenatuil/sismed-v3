// @vitest-environment node
import { PDFDocument, StandardFonts } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { fakeRuns } from '../../test/fakeRun'
import { textOfPdf } from './pdfText'

async function fakePdf(pages: string[][]) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const lines of pages) {
    const page = doc.addPage()
    lines.forEach((l, i) => page.drawText(l, { x: 50, y: 750 - i * 20, size: 12, font }))
  }
  const bytes = await doc.save()
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

describe('textOfPdf', () => {
  it('saca el texto con sus saltos de línea y solo de las primeras páginas', async () => {
    const [run] = fakeRuns(1)
    const data = await fakePdf([
      ['Paciente: Ana Ficticia', `RUN: ${run}`],
      ['Pagina dos'],
      ['Pagina tres'],
      ['Pagina cuatro'],
    ])
    const text = await textOfPdf(pdfjs, data)
    expect(text).toContain('Paciente: Ana Ficticia\n')
    expect(text).toContain(`RUN: ${run}`)
    expect(text).toContain('Pagina tres')
    expect(text).not.toContain('Pagina cuatro')
    // No toca el buffer original (se usa después para guardar el PDF).
    expect(data.byteLength).toBeGreaterThan(0)
  })

  it('falla con un archivo que no es PDF', async () => {
    await expect(textOfPdf(pdfjs, new TextEncoder().encode('hola').buffer as ArrayBuffer)).rejects.toThrow()
  })
})
