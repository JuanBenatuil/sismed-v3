import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { UploadStatus } from '../../ports/CloudPort'
import { Attachments, phoneLink, type AttachmentsApi } from './Attachments'

vi.mock('qrcode', () => ({ toDataURL: async () => 'data:image/png;base64,AAAA' }))

function fakeApi(statuses: UploadStatus[]) {
  const api = {
    openUpload: vi.fn(async () => 'https://www.googleapis.com/upload/drive/v3/files?upload_id=1'),
    uploadStatus: vi.fn(async () => statuses.shift() ?? { state: 'receiving' as const, received: 0 }),
    uploadFile: vi.fn(async (_u: string, f: Blob, p?: (n: number) => void) => {
      p?.(f.size)
      return { id: 'f2', name: 'examen.pdf', size: f.size }
    }),
    attach: vi.fn(async () => {}),
    detach: vi.fn(async () => {}),
  } satisfies AttachmentsApi
  return api
}

describe('Adjuntos (#83)', () => {
  it('el enlace del QR abre la página del celular con la sesión después del #', () => {
    expect(phoneLink('https://www.googleapis.com/upload/x?a=1', 'https://app.ejemplo/sismed-v3/')).toBe(
      'https://app.ejemplo/sismed-v3/subir.html#https%3A%2F%2Fwww.googleapis.com%2Fupload%2Fx%3Fa%3D1',
    )
  })

  it('muestra el QR a pantalla completa, el avance y suma el video al terminar', async () => {
    const user = userEvent.setup()
    const api = fakeApi([
      { state: 'receiving', received: 0 },
      { state: 'receiving', received: 12 * 1024 * 1024 },
      { state: 'done', file: { id: 'f1', name: 'Video del celular 10.42', size: 38 * 1024 * 1024 } },
    ])
    render(<Attachments consultationId="c1" list={[]} pdfName="Informe.pdf" api={api} />)
    await user.click(screen.getByRole('button', { name: 'Subir video desde el celular' }))
    const dialog = await screen.findByRole('dialog', { name: 'Escanea con la cámara del celular' })
    expect(dialog).toBeInTheDocument()
    expect(await screen.findByRole('img', { name: /Código QR/ })).toBeInTheDocument()
    expect(await screen.findByText('Esperando el celular…', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(await screen.findByText('Recibiendo el video: 12 MB…', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(
      await screen.findByText(/^Listo: llegó Video del celular/, {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(api.attach).toHaveBeenCalledWith('c1', expect.objectContaining({ id: 'f1' }), 'celular')
    await user.click(screen.getByRole('button', { name: 'Volver al envío' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }, 10_000)

  it('sube otro archivo desde el PC y lo suma como adjunto', async () => {
    const user = userEvent.setup()
    const api = fakeApi([])
    render(<Attachments consultationId="c1" list={[]} pdfName="Informe.pdf" api={api} />)
    await user.upload(screen.getByLabelText('u otro archivo'), new File(['x'], 'examen.pdf'))
    await waitFor(() =>
      expect(api.attach).toHaveBeenCalledWith('c1', expect.objectContaining({ id: 'f2' }), 'archivo'),
    )
    expect(api.openUpload).toHaveBeenCalledWith('c1', 'examen.pdf')
  })

  it('lista los adjuntos con su enlace y permite quitarlos; sin internet no deja subir', async () => {
    const user = userEvent.setup()
    const api = fakeApi([])
    const list = [
      {
        fileId: 'f1',
        name: 'Video del celular 10.42',
        size: 38 * 1024 * 1024,
        link: 'https://drive.ficticio/f1',
        source: 'celular' as const,
        addedAt: '',
      },
    ]
    render(
      <Attachments
        consultationId="c1"
        list={list}
        pdfName="Informe.pdf"
        api={api}
        disabled="Para adjuntar archivos hace falta internet."
      />,
    )
    expect(screen.getByRole('link', { name: 'Video del celular 10.42' })).toHaveAttribute(
      'href',
      'https://drive.ficticio/f1',
    )
    expect(screen.getByText('38 MB')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Subir video desde el celular' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar Video del celular 10.42' }))
    expect(api.detach).toHaveBeenCalledWith('c1', 'f1')
  })
})
