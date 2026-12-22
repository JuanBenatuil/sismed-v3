import { loadPdfJs } from './loadPdfJs'

// Los informes usan letras estándar que el PDF no trae dentro: pdf.js necesita sus archivos.
const FONTS = import.meta.glob<string>('/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', {
  eager: true,
  query: '?url',
  import: 'default',
})

class FontFactory {
  async fetch({ filename }: { filename: string }) {
    const url = FONTS[`/node_modules/pdfjs-dist/standard_fonts/${filename}`]
    const res = url ? await fetch(url) : undefined
    if (!res?.ok) throw new Error(`Sin la letra ${filename}`)
    return new Uint8Array(await res.arrayBuffer())
  }
}

/** Dibuja cada página del PDF en un canvas del ancho pedido (px reales) y lo entrega en orden. */
export async function drawPdf(
  data: ArrayBuffer,
  width: number,
  onPage: (canvas: HTMLCanvasElement) => void,
  signal: AbortSignal,
) {
  const pdfjs = await loadPdfJs()
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    verbosity: 0,
    useSystemFonts: false,
    useWorkerFetch: false,
    BinaryDataFactory: FontFactory,
  })
  try {
    const doc = await task.promise
    for (let n = 1; n <= doc.numPages && !signal.aborted; n++) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      if (!signal.aborted) onPage(canvas)
    }
  } finally {
    await task.destroy()
  }
}
