import { useCallback, useEffect, useRef, useState } from 'react'
import {
  cameraErrorMessage,
  cameraSupported,
  grabFrame,
  listCameras,
  openCamera,
  rememberCamera,
  rememberedCamera,
  stopStream,
  type CameraDevice,
} from '../../adapters/camera/browserCamera'
import { Icon } from './Icon'

/** Pausa mínima entre dos fotos: mantener el espacio o el pedal no saca una ráfaga (#76). */
export const CAPTURE_GAP_MS = 800

type State = { s: 'starting' } | { s: 'live' } | { s: 'error'; message: string }

/** Teclas que no deben capturar foto (el médico está escribiendo). */
function isTyping(el: EventTarget | null) {
  return el instanceof HTMLElement && el.closest('input, textarea, select, [contenteditable]') !== null
}

/**
 * Vista en vivo de la cámara/endoscopio con captura por botón, barra espaciadora o pedal
 * (los pedales USB suelen enviar una tecla: espacio o Enter).
 */
export function CameraPanel({ onCapture }: { onCapture: (image: Blob) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [state, setState] = useState<State>(() =>
    cameraSupported()
      ? { s: 'starting' }
      : { s: 'error', message: 'Este navegador no permite usar cámaras.' },
  )
  const [cameras, setCameras] = useState<CameraDevice[]>([])
  const [cameraId, setCameraId] = useState(() => rememberedCamera())
  const [attempt, setAttempt] = useState(0)
  const [flash, setFlash] = useState(false)
  const [activeId, setActiveId] = useState<string>()
  const lastShot = useRef(0)

  useEffect(() => {
    if (!cameraSupported()) return
    let alive = true
    openCamera(cameraId)
      .catch((e: unknown) => {
        // La cámara recordada ya no está (otro PC, se desconectó): probar con cualquiera.
        if (cameraId && e instanceof DOMException && e.name === 'OverconstrainedError') return openCamera()
        throw e
      })
      .then(async (stream) => {
        if (!alive) return stopStream(stream)
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
        setActiveId(stream.getVideoTracks()[0]?.getSettings().deviceId)
        setState({ s: 'live' })
        setCameras(await listCameras())
      })
      .catch((e: unknown) => alive && setState({ s: 'error', message: cameraErrorMessage(e) }))
    return () => {
      alive = false
      stopStream(streamRef.current)
      streamRef.current = null
    }
  }, [cameraId, attempt])

  const capture = useCallback(async () => {
    if (!videoRef.current || state.s !== 'live') return
    const now = Date.now()
    if (now - lastShot.current < CAPTURE_GAP_MS) return
    lastShot.current = now
    try {
      onCapture(await grabFrame(videoRef.current))
      setFlash(true)
      setTimeout(() => setFlash(false), 180)
    } catch (e) {
      setState({ s: 'error', message: e instanceof Error ? e.message : 'No se pudo capturar.' })
    }
  }, [onCapture, state.s])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || isTyping(e.target)) return
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault()
        void capture()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [capture])

  const active = cameras.find((c) => c.id === activeId)

  return (
    <section className="camera" aria-label="Cámara">
      <div className="camera__bar">
        <span className="camera__live truncate" title={active?.label}>
          <span className={state.s === 'live' ? 'camera__rec' : 'camera__rec camera__rec--off'} />
          {state.s === 'live' ? `En vivo${active ? ` · ${active.label}` : ''}` : 'Cámara apagada'}
        </span>
        {cameras.length > 1 && (
          <label className="camera__select">
            <span className="sr-only">Cámara</span>
            <select
              value={active?.id ?? cameraId ?? ''}
              onChange={(e) => {
                rememberCamera(e.target.value)
                setState({ s: 'starting' })
                setCameraId(e.target.value)
              }}
            >
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className="camera__icon"
          aria-label="Reconectar cámara"
          title="Reconectar cámara"
          onClick={() => {
            setState({ s: 'starting' })
            setAttempt((n) => n + 1)
          }}
        >
          <Icon name="refresh" />
        </button>
      </div>
      <div className={flash ? 'camera__screen camera__screen--flash' : 'camera__screen'}>
        <video ref={videoRef} autoPlay playsInline muted hidden={state.s !== 'live'} />
        {state.s === 'starting' && <span className="camera__msg">Abriendo la cámara…</span>}
        {state.s === 'error' && (
          <span className="camera__msg" role="alert">
            {state.message} Revisa que esté conectada y usa “Reconectar cámara”, o agrega fotos desde un
            archivo.
          </span>
        )}
      </div>
      <div className="camera__actions">
        <button type="button" className="camera__shoot" onClick={capture} disabled={state.s !== 'live'}>
          <span className="camera__rec" />
          Capturar foto
        </button>
        <span className="camera__hint">o barra espaciadora / pedal</span>
      </div>
    </section>
  )
}
