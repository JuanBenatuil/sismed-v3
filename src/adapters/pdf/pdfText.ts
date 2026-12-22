import { loadPdfJs } from './loadPdfJs'

/**
 * Texto de un PDF con pdf.js (#62). Solo se leen las primeras páginas: el RUN, el nombre y la
 * fecha van arriba, y así una carpeta con cientos de informes se lee rápido.
 */
type PdfJs = Pick<typeof import('pdfjs-dist'), 'getDocument'>

export const PAGES_TO_READ = 3

/** Une los trozos de texto de pdf.js respetando los saltos de línea. */
export async function textOfPdf(pdfjs: PdfJs, data: ArrayBuffer, pages = PAGES_TO_READ): Promise<string> {
  // pdf.js se queda con el buffer que recibe: se le pasa una copia.
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), verbosity: 0 })
  try {
    const doc = await task.promise
    const lines: string[] = []
    for (let n = 1; n <= Math.min(pages, doc.numPages); n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      let line = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        line += item.str
        if (item.hasEOL) {
          lines.push(line)
          line = ''
        }
      }
      lines.push(line, '')
    }
    return lines.join('\n')
  } finally {
    await task.destroy()
  }
}

export async function pdfTextInBrowser(data: ArrayBuffer): Promise<string> {
  return textOfPdf(await loadPdfJs(), data)
}
