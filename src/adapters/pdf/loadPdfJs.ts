type PdfJs = typeof import('pdfjs-dist')

let loaded: Promise<PdfJs> | undefined

/** Carga pdf.js en el navegador recién cuando se usa (pesa ~1 MB), con su worker. */
export function loadPdfJs(): Promise<PdfJs> {
  loaded ??= (async () => {
    const [pdfjs, worker] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ])
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    return pdfjs
  })()
  return loaded
}
