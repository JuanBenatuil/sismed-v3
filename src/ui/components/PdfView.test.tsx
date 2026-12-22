import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PdfView } from './PdfView'

const drawPdf = vi.hoisted(() => vi.fn())
vi.mock('../../adapters/pdf/drawPdf', () => ({ drawPdf }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('en el computador usa el visor del navegador', () => {
  render(<PdfView url="blob:x" params="#toolbar=0" title="Vista previa" />)
  expect(screen.getByTitle('Vista previa')).toHaveAttribute('src', 'blob:x#toolbar=0')
  expect(drawPdf).not.toHaveBeenCalled()
})

it('en el celular dibuja las hojas, y avisa si no puede', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 16) Chrome/150 Mobile')
  vi.stubGlobal('fetch', async () => ({ arrayBuffer: async () => new ArrayBuffer(1) }))
  drawPdf.mockImplementationOnce(async (_d, _w, onPage) => {
    onPage(document.createElement('canvas'))
    onPage(document.createElement('canvas'))
  })
  const { container, rerender } = render(<PdfView url="blob:x" title="Vista previa" />)
  await waitFor(() => expect(container.querySelectorAll('canvas')).toHaveLength(2))
  expect(container.querySelector('iframe')).toBeNull()

  drawPdf.mockRejectedValueOnce(new Error('roto'))
  rerender(<PdfView url="blob:y" title="Vista previa" />)
  expect(await screen.findByText('No se pudo mostrar el PDF aquí.')).toBeInTheDocument()
})
