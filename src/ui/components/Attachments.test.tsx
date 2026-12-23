import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UploadStatus } from '../../ports/CloudPort'
import { Uploads, type UploadsApi } from '../uploads'
import { Attachments, phoneLink } from './Attachments'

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
  } satisfies UploadsApi
  return api
}

const video = { id: 'f1', name: 'Video del celular 10.42', size: 38 * 1024 * 1024 }

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('Adjuntos (#83)', () => {
  it('si se cierra el QR antes de tiempo, el video igual se adjunta (#112)', async () => {
    const user = userEvent.setup()
    const api = fakeApi([
      { state: 'receiving', received: 5 * 1024 * 1024 },
      { state: 'done', file: video },
    ])
    render(
      <Attachments
        consultationId="c1"
        list={[]}
        pdfName="Informe.pdf"
        uploads={new Uploads(api)}
        onDetach={() => {}}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Subir video desde el celular' }))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Esperando el celular…')).toBeInTheDocument()
    expect(await screen.findByText(/^Recibiendo 5,0 MB/, {}, { timeout: 3000 })).toBeInTheDocument()
    await waitFor(() => expect(api.attach).toHaveBeenCalledWith('c1', video, 'celular'), { timeout: 3000 })
    await waitFor(() => expect(screen.queryByText(/^Recibiendo/)).not.toBeInTheDocument())
  }, 10_000)

  it('sin internet lo dice en vez de quedarse esperando al celular', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const user = userEvent.setup()
    render(
      <Attachments
        consultationId="c1"
        list={[]}
        pdfName="Informe.pdf"
        uploads={new Uploads(fakeApi([]))}
        onDetach={() => {}}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Subir video desde el celular' }))
    expect(within(screen.getByRole('dialog')).getByText(/^Falta internet/)).toBeInTheDocument()
  })

  it('al volver a abrir la app sigue esperando el video; cancelado, no', async () => {
    const before = new Uploads(fakeApi([]))
    before.startPhone('c1')
    const cancelled = before.startPhone('c2')
    await waitFor(() => expect(before.list().every((u) => u.url)).toBe(true))
    before.remove(cancelled)
    before.stop()

    const api = fakeApi([{ state: 'done', file: video }])
    const after = new Uploads(api)
    after.resume()
    await waitFor(() => expect(api.attach).toHaveBeenCalledWith('c1', video, 'celular'))
    expect(api.attach).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(localStorage.getItem('sismed.phoneUploads')).toBeNull())
  })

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
    render(
      <Attachments
        consultationId="c1"
        list={[]}
        pdfName="Informe.pdf"
        uploads={new Uploads(api)}
        onDetach={() => {}}
      />,
    )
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
    render(
      <Attachments
        consultationId="c1"
        list={[]}
        pdfName="Informe.pdf"
        uploads={new Uploads(api)}
        onDetach={() => {}}
      />,
    )
    await user.upload(screen.getByLabelText('u otro archivo'), new File(['x'], 'examen.pdf'))
    await waitFor(() =>
      expect(api.attach).toHaveBeenCalledWith('c1', expect.objectContaining({ id: 'f2' }), 'archivo'),
    )
    expect(api.openUpload).toHaveBeenCalledWith('c1', 'examen.pdf')
  })

  it('lista los adjuntos con su enlace y permite quitarlos; sin internet no deja subir', async () => {
    const user = userEvent.setup()
    const onDetach = vi.fn()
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
        uploads={new Uploads(fakeApi([]))}
        onDetach={onDetach}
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
    expect(onDetach).toHaveBeenCalledWith('f1')
  })
})
