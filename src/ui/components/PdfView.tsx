import { useEffect, useRef, useState } from 'react'

/** Los celulares no muestran un PDF dentro de la página (Android) o solo su primera hoja (iPhone). */
const drawsItself = () =>
  navigator.pdfViewerEnabled === false || /Android|iPhone|iPad/i.test(navigator.userAgent)

/** PDF en pantalla: el visor del navegador en el computador; en el celular, las hojas dibujadas (#114). */
export function PdfView({ url, title, params = '' }: { url: string; title: string; params?: string }) {
  return drawsItself() ? (
    <PdfPages key={url} url={url} title={title} />
  ) : (
    <iframe className="pdf-preview__frame" src={url + params} title={title} />
  )
}

function PdfPages({ url, title }: { url: string; title: string }) {
  const pages = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const box = pages.current!
    const stop = new AbortController()
    void (async () => {
      try {
        const [{ drawPdf }, data] = await Promise.all([
          import('../../adapters/pdf/drawPdf'),
          fetch(url).then((r) => r.arrayBuffer()),
        ])
        if (stop.signal.aborted) return
        const width = box.clientWidth * Math.min(window.devicePixelRatio || 1, 3)
        await drawPdf(
          data,
          width,
          (canvas) => {
            box.append(canvas)
            setState('ready')
          },
          stop.signal,
        )
      } catch {
        if (!stop.signal.aborted) setState('failed')
      }
    })()
    return () => {
      stop.abort()
      box.replaceChildren()
    }
  }, [url])

  return (
    <div className="pdf-pages" role="region" aria-label={title}>
      {state !== 'ready' && (
        <p className="muted" role="status">
          {state === 'loading' ? 'Preparando la vista previa…' : 'No se pudo mostrar el PDF aquí.'}
        </p>
      )}
      <div ref={pages} />
    </div>
  )
}
