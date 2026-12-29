import { useCallback, useEffect, useRef, useState } from 'react'
import {
  cameraErrorMessage,
  cameraSupported,
  grabFrame,
  listCameras,
  NoFrameYet,
  openCamera,
  rememberCamera,
  rememberedCamera,
  stopStream,
  type CameraDevice,
} from '../../adapters/camera/browserCamera'
import { Icon } from './Icon'

/**
 * Solo frena un disparo doble (rebote del pedal, doble clic): no se nota al tomar fotos seguidas.
 * La ráfaga al dejar apretado el espacio o el pedal se corta ignorando las repeticiones de la tecla (#76).
 */
export const CAPTURE_GAP_MS = 300

type State = { s: 'starting' } | { s: 'live' } | { s: 'error'; message: string }

const LOST = 'La cámara se desconectó.'

/** El médico está escribiendo: la tecla no es para la cámara. */
function isTyping(el: EventTarget | null) {
  return (
    el instanceof HTMLElement &&
    el.closest('input:not([type=file]), textarea, select, [contenteditable]') !== null
  )
}

/**
 * Vista en vivo de la cámara/endoscopio con captura por botón, barra espaciadora o pedal
 * (los pedales USB suelen enviar una tecla: espacio o Enter).
 */
export function CameraPanel({
  onCapture,
}: {
  /** Guarda la foto; false si no se pudo (la pantalla muestra por qué). */
  onCapture: (image: Blob) => Promise<boolean>
}) {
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
  const shootRef = useRef<HTMLButtonElement>(null)
  /**
   * Se llegó con Tab al botón que tiene el foco: espacio y Enter lo aprietan. Si el foco quedó ahí por
   * un clic del mouse, la tecla es del pedal y saca la foto. (`:focus-visible` no los distingue: Chrome
   * lo activa con cualquier tecla.)
   */
  const tabbed = useRef(false)
  const pickRef = useRef<HTMLDivElement>(null)
  const [picking, setPicking] = useState(false)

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
        const track = stream.getVideoTracks()[0]
        // Se soltó el cable: sin esto quedaba "En vivo" sacando fotos negras.
        track?.addEventListener('ended', () => {
          if (alive) setState({ s: 'error', message: LOST })
        })
        setActiveId(track?.getSettings().deviceId)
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
    const track = streamRef.current?.getVideoTracks()[0]
    if (track?.readyState === 'ended') return setState({ s: 'error', message: LOST })
    try {
      // El destello confirma que la foto quedó guardada, no solo tomada.
      if (!(await onCapture(await grabFrame(videoRef.current)))) return
      setFlash(true)
      setTimeout(() => setFlash(false), 180)
    } catch (e) {
      // Pedal recién abierta la cámara: no hay nada que fotografiar todavía, pero la cámara está bien (#117).
      if (e instanceof NoFrameYet) {
        lastShot.current = 0
        return
      }
      setState({ s: 'error', message: e instanceof Error ? e.message : 'No se pudo capturar.' })
    }
  }, [onCapture, state.s])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbed.current = true
      if (isTyping(e.target)) return
      if (tabbed.current && e.target !== document.body && e.target !== shootRef.current) return
      // Con una ventana abierta (ej. descartar), las teclas son de la ventana.
      if (document.querySelector('[aria-modal="true"]')) return
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        // También en las repeticiones: con el foco en el botón, dejar Enter apretado lo seguiría apretando.
        e.preventDefault()
        if (e.repeat) return
        setPicking(false)
        void capture()
      }
    }
    const onPointer = () => {
      tabbed.current = false
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer, true)
    }
  }, [capture])

  // La lista de cámaras se cierra con Escape o con un clic afuera.
  useEffect(() => {
    if (!picking) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPicking(false)
    const onDown = (e: PointerEvent) => {
      if (!pickRef.current?.contains(e.target as Node)) setPicking(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [picking])

  const active = cameras.find((c) => c.id === activeId)
  const reconnect = () => {
    setState({ s: 'starting' })
    setAttempt((n) => n + 1)
  }

  return (
    <section className="camera" aria-label="Cámara">
      <div className="camera__bar">
        <span className="camera__live truncate" title={active?.label}>
          <span className={state.s === 'live' ? 'camera__rec' : 'camera__rec camera__rec--off'} />
          {state.s === 'live' ? `En vivo${active ? ` · ${active.label}` : ''}` : 'Cámara apagada'}
        </span>
        {cameras.length > 1 && (
          // Lista propia y no un <select>: con el del navegador abierto, el pedal no llegaba a la cámara.
          <div className="camera__pick" ref={pickRef}>
            <button
              type="button"
              className="camera__pick-btn"
              aria-expanded={picking}
              onClick={() => setPicking((v) => !v)}
            >
              Cambiar cámara
              <Icon name="chevronDown" size={14} />
            </button>
            {picking && (
              <ul className="camera__pick-list" aria-label="Cámaras">
                {cameras.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="truncate"
                      title={c.label}
                      aria-current={c.id === activeId ? 'true' : undefined}
                      onClick={() => {
                        setPicking(false)
                        if (c.id === activeId && state.s === 'live') return
                        rememberCamera(c.id)
                        setState({ s: 'starting' })
                        setCameraId(c.id)
                        setAttempt((n) => n + 1)
                      }}
                    >
                      {c.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {/* Con un problema, el botón va con texto junto al mensaje. */}
        {state.s !== 'error' && (
          <button
            type="button"
            className="camera__icon"
            aria-label="Reconectar cámara"
            title="Reconectar cámara"
            onClick={reconnect}
          >
            <Icon name="refresh" />
          </button>
        )}
      </div>
      <div className={flash ? 'camera__screen camera__screen--flash' : 'camera__screen'}>
        <video ref={videoRef} autoPlay playsInline muted hidden={state.s !== 'live'} />
        {state.s === 'starting' && <span className="camera__msg">Abriendo la cámara…</span>}
        {state.s === 'error' && (
          <div className="camera__msg">
            <p role="alert">
              {cameraSupported()
                ? `${state.message} Revisa que esté conectada, o agrega fotos desde un archivo.`
                : `${state.message} Agrega las fotos desde un archivo.`}
            </p>
            {cameraSupported() && (
              <button type="button" className="btn btn--secondary" onClick={reconnect}>
                <Icon name="refresh" />
                Reconectar cámara
              </button>
            )}
          </div>
        )}
      </div>
      <div className="camera__actions">
        <button
          type="button"
          className="camera__shoot"
          ref={shootRef}
          onClick={capture}
          disabled={state.s !== 'live'}
        >
          <span className="camera__rec" />
          Capturar foto
        </button>
        <span className="camera__hint">o barra espaciadora / pedal</span>
      </div>
    </section>
  )
}
