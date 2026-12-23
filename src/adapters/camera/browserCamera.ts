/**
 * Cámara/endoscopio vía el navegador (getUserMedia). El endoscopio USB se ve como una cámara más.
 * La cámara elegida se recuerda en este PC (localStorage), no en la nube: cada PC tiene la suya.
 */
const KEY = 'sismed.camera'

export interface CameraDevice {
  id: string
  label: string
}

export function cameraSupported() {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

export function rememberedCamera(): string | undefined {
  return localStorage.getItem(KEY) ?? undefined
}

export function rememberCamera(id: string) {
  localStorage.setItem(KEY, id)
}

export async function listCameras(): Promise<CameraDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Cámara ${i + 1}` }))
}

/** Abre la cámara pedida (o la recordada, o cualquiera) en la mejor resolución disponible. */
export function openCamera(id?: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(id ? { deviceId: { exact: id } } : {}),
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  })
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop())
}

/** La cámara ya está abierta, pero todavía no llega su primera imagen. */
export class NoFrameYet extends Error {}

/** Toma el cuadro actual del video como JPEG. */
export function grabFrame(video: HTMLVideoElement, quality = 0.92): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx || !canvas.width) return Promise.reject(new NoFrameYet('La cámara todavía no muestra imagen'))
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo capturar'))), 'image/jpeg', quality),
  )
}

/** Mensaje claro para el médico según el error del navegador. */
export function cameraErrorMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError') return 'El navegador no tiene permiso para usar la cámara.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No se encontró la cámara.'
  if (name === 'NotReadableError') return 'La cámara está ocupada por otro programa.'
  return 'No se pudo abrir la cámara.'
}
