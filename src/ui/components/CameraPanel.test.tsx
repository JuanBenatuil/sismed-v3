import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NoFrameYet } from '../../adapters/camera/browserCamera'
import { CameraPanel, CAPTURE_GAP_MS } from './CameraPanel'

vi.mock('../../adapters/camera/browserCamera', async (original) => ({
  ...(await original<typeof import('../../adapters/camera/browserCamera')>()),
  cameraSupported: () => true,
  openCamera: async () => stream,
  listCameras: async () => [
    { id: 'a', label: 'Endoscopio' },
    { id: 'b', label: 'Webcam' },
  ],
  grabFrame: async () => frame(),
}))

let track: EventTarget & { readyState: string; stop: () => void; getSettings: () => { deviceId: string } }
let stream: MediaStream
let frame: () => Blob

beforeEach(() => {
  frame = () => new Blob(['x'], { type: 'image/jpeg' })
  track = Object.assign(new EventTarget(), {
    readyState: 'live',
    stop: () => {},
    getSettings: () => ({ deviceId: 'a' }),
  })
  stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream
})
afterEach(() => vi.restoreAllMocks())

async function abrir(extra?: React.ReactNode) {
  const onCapture = vi.fn(async () => true)
  render(
    <>
      <CameraPanel onCapture={onCapture} />
      {extra}
    </>,
  )
  await screen.findByRole('button', { name: 'Cambiar cámara' })
  return onCapture
}

const espacio = (el: Element = document.body) => fireEvent.keyDown(el, { code: 'Space', key: ' ' })

describe('Cámara (#112)', () => {
  it('si se desconecta avisa y ya no saca fotos', async () => {
    const onCapture = await abrir()
    act(() => {
      track.readyState = 'ended'
      track.dispatchEvent(new Event('ended'))
    })
    expect(screen.getByRole('alert')).toHaveTextContent('La cámara se desconectó.')
    expect(screen.getByRole('button', { name: 'Capturar foto' })).toBeDisabled()
    espacio()
    expect(onCapture).not.toHaveBeenCalled()
  })

  it('con la lista de cámaras abierta, el espacio la cierra y saca la foto', async () => {
    const user = userEvent.setup()
    const onCapture = await abrir()
    const pick = screen.getByRole('button', { name: 'Cambiar cámara' })
    await user.click(pick)
    expect(screen.getByRole('button', { name: 'Webcam' })).toBeInTheDocument()
    espacio(pick)
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('button', { name: 'Webcam' })).not.toBeInTheDocument()
  })

  it('si se llegó con Tab a otro botón, la tecla lo aprieta y no saca foto', async () => {
    const user = userEvent.setup()
    const onCapture = await abrir()
    await user.tab()
    await user.keyboard(' ')
    expect(screen.getByRole('button', { name: 'Webcam' })).toBeInTheDocument()
    expect(onCapture).not.toHaveBeenCalled()
  })

  it('con una ventana abierta las teclas no sacan fotos', async () => {
    const onCapture = await abrir(
      <div role="alertdialog" aria-modal="true">
        <button type="button">Volver</button>
      </div>,
    )
    espacio(screen.getByRole('button', { name: 'Volver' }))
    espacio()
    expect(onCapture).not.toHaveBeenCalled()
  })

  it('la tecla antes de la primera imagen no apaga la cámara (#117)', async () => {
    const onCapture = await abrir()
    frame = () => {
      throw new NoFrameYet()
    }
    espacio()
    await act(async () => {})
    expect(onCapture).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    frame = () => new Blob(['x'], { type: 'image/jpeg' })
    espacio()
    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1))
  })

  it('dejar el pedal apretado saca una sola foto (#76)', async () => {
    const onCapture = await abrir()
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    espacio()
    for (let i = 0; i < 5; i++) {
      now += 500
      const sigue = fireEvent.keyDown(document.body, { code: 'Space', key: ' ', repeat: true })
      expect(sigue).toBe(false)
    }
    await act(async () => {})
    expect(onCapture).toHaveBeenCalledTimes(1)
  })

  it('se puede sacar la siguiente enseguida, pero un disparo doble cuenta una vez', async () => {
    const onCapture = await abrir()
    let now = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    espacio()
    now += 100
    espacio()
    now += CAPTURE_GAP_MS - 100
    espacio()
    await act(async () => {})
    expect(onCapture).toHaveBeenCalledTimes(2)
  })

  it('al desconectarse ofrece un botón con texto para reconectar', async () => {
    const user = userEvent.setup()
    await abrir()
    act(() => {
      track.readyState = 'ended'
      track.dispatchEvent(new Event('ended'))
    })
    track.readyState = 'live'
    await user.click(screen.getByRole('button', { name: 'Reconectar cámara' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})
