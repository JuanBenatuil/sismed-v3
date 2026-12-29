// @vitest-environment node
import { PDFDocument } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { textOfPdf } from '../adapters/pdf/pdfText'
import { EMPTY_LETTERHEAD } from '../domain/letterhead'
import { cleanDesign } from '../domain/pdfDesign'
import { buildReportPdf, layoutRuns, type ReportPdfInput } from './reportPdf'

// PNG de 1×1 px generado a mano (no es una foto real).
const PIXEL = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
)

const base: ReportPdfInput = {
  letterhead: {
    ...EMPTY_LETTERHEAD,
    name: 'Dra. Prueba Ficticia',
    specialty: 'Otorrinolaringología',
    contact: 'Consulta 123',
  },
  patient: { name: 'Paciente de Prueba Ñúñez', runBody: 11111111 },
  consultation: { date: '2026-12-19', kind: 'Nasofibroscopía', report: 'Fosas nasales permeables.' },
  photos: [],
}

async function pages(bytes: Uint8Array) {
  return (await PDFDocument.load(bytes)).getPageCount()
}

describe('layoutRuns', () => {
  // Cada carácter mide 1; en negrita, 2.
  const measure = (s: string, r: { b?: true }) => s.length * (r.b ? 2 : 1)
  const texts = (lines: { text: string }[][]) => lines.map((l) => l.map((s) => s.text).join('|'))
  it('corta por palabras y mantiene el formato de cada trozo', () => {
    const lines = layoutRuns([{ text: 'Nariz:', b: true }, { text: ' uno dos tres' }], 16, measure)
    expect(texts(lines)).toEqual(['Nariz:| uno', 'dos tres'])
    expect(lines[0][1]).toMatchObject({ x: 12, w: 4 })
  })
  it('una palabra con dos formatos no se separa', () => {
    expect(texts(layoutRuns([{ text: 'aa ' }, { text: 'bb', b: true }, { text: 'cc' }], 6, measure))).toEqual(
      ['aa', 'bb|cc'],
    )
  })
  it('corta una palabra más larga que la línea', () => {
    expect(texts(layoutRuns([{ text: 'abcdefghij' }], 4, measure))).toEqual(['abcd', 'efgh', 'ij'])
  })
})

describe('buildReportPdf', () => {
  it('dibuja el informe con formato sin mostrar las marcas (#68)', async () => {
    const report = '## Hallazgos\n**Nariz:** *leve* ++desviación++.\n\t\tSangría.\n1. Uno\n\t- Uno a\n2. Dos'
    const bytes = await buildReportPdf({ ...base, consultation: { ...base.consultation, report } })
    expect(await pages(bytes)).toBe(1)
  })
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

  it('dibuja ≥, ≤, →, griegas y ✓, y avisa solo de lo que no puede (#112)', async () => {
    const missing: string[] = []
    const onMissing = (c: string[]) => void missing.push(...c)
    const report = 'Pólipo **≥ 3 mm** y ≤ 5\u202fmm → control. α β γ Δ μ Ω ✓ SpO₂'
    await buildReportPdf({ ...base, consultation: { ...base.consultation, report }, onMissing })
    expect(missing).toEqual([])
    await buildReportPdf({ ...base, consultation: { ...base.consultation, report: 'Bien 😀' }, onMissing })
    expect(missing).toEqual(['😀'])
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

describe('rótulos de las fotos', () => {
  const photo = (label: string) => ({ bytes: PIXEL, format: 'png' as const, label })
  const text = async (labels: string[]) => {
    const bytes = await buildReportPdf({ ...base, photos: labels.map(photo) })
    return (await textOfPdf(pdfjs, bytes.slice().buffer as ArrayBuffer)).replace(/\s+/g, ' ')
  }

  it('un título largo sale entero, también en mayúsculas o guardado con el límite anterior', async () => {
    const labels = [
      'Cuerda vocal izquierda con lesión polipoidea',
      'CUERDA VOCAL DERECHA CON EDEMA Y ERITEMA DIFUSO',
      'Eritema interaritenoideo compatible con reflujo hoy',
      'w'.repeat(60),
    ]
    const out = await text(labels)
    expect(out).not.toContain('…')
    // Sin espacios: el PDF parte el título en dos líneas.
    const compact = out.replace(/ /g, '')
    for (const l of labels) expect(compact).toContain(l.replace(/ /g, ''))
  })
})

it('el motivo, el nombre del examen y un subtítulo largos salen enteros', async () => {
  const kind = 'Nasofibroscopía con videoestroboscopia'
  const reason =
    'Disfonía de varios meses de evolución que empeora en la tarde, con carraspeo y sensación de cuerpo extraño'
  const title = 'Hallazgos de la laringe en reposo y durante la fonación sostenida, con maniobras'
  const bytes = await buildReportPdf({
    ...base,
    consultation: { date: '2026-12-19', kind, reason, report: `## ${title}\nTexto.` },
  })
  const out = (await textOfPdf(pdfjs, bytes.slice().buffer as ArrayBuffer)).replace(/\s+/g, '')
  expect(out).not.toContain('…')
  for (const s of [kind, reason, title]) expect(out).toContain(s.replace(/\s/g, ''))
})
