import type { UploadedFile, UploadStatus } from '../../ports/CloudPort'

/**
 * Subida resumible de Google Drive (#83, ADR 0006). La URL de la sesión la crea el PC con su
 * acceso; quien la tenga puede subir UN archivo a esa carpeta durante una semana, sin token.
 * Así el celular sube el video directo al Drive del médico sin iniciar sesión.
 */

/** Trozos de 8 MB (múltiplo de 256 KB, como pide Drive). */
export const CHUNK = 8 * 1024 * 1024

function parseFile(json: { id: string; name: string; mimeType?: string; size?: string | number }) {
  return {
    id: json.id,
    name: json.name,
    mimeType: json.mimeType,
    size: json.size === undefined ? undefined : Number(json.size),
  }
}

/** "bytes=0-1048575" → 1048576 bytes ya recibidos. Sin encabezado: 0 (o el navegador no lo deja leer). */
export function receivedFrom(range: string | null) {
  const m = range?.match(/bytes=\d+-(\d+)/)
  return m ? Number(m[1]) + 1 : 0
}

/** Pregunta cuánto llegó. Lo usa el PC para mostrar el progreso mientras sube el celular. */
export async function uploadStatus(
  url: string,
  f: typeof fetch = fetch.bind(globalThis),
): Promise<UploadStatus> {
  const res = await f(url, { method: 'PUT', headers: { 'Content-Range': 'bytes */*' } })
  if (res.status === 308) return { state: 'receiving', received: receivedFrom(res.headers.get('Range')) }
  if (res.ok) return { state: 'done', file: parseFile(await res.json()) }
  if (res.status === 404 || res.status === 410) return { state: 'expired' }
  throw new Error(`Drive respondió ${res.status}`)
}

/**
 * Sube un archivo por trozos. Si se corta, retoma desde lo que Drive confirma.
 * `onProgress` recibe los bytes enviados.
 */
export async function uploadInChunks(
  url: string,
  file: Blob,
  onProgress: (sent: number) => void = () => {},
  f: typeof fetch = fetch.bind(globalThis),
  chunk = CHUNK,
): Promise<UploadedFile> {
  const total = file.size
  let start = 0
  let retries = 0
  for (;;) {
    const end = Math.min(start + chunk, total)
    let res: Response
    try {
      res = await f(url, {
        method: 'PUT',
        headers: total ? { 'Content-Range': `bytes ${start}-${end - 1}/${total}` } : {},
        body: file.slice(start, end),
      })
    } catch (e) {
      // Se cortó la red: se pregunta a Drive hasta dónde llegó y se sigue desde ahí.
      if (++retries > 5) throw e
      await new Promise((r) => setTimeout(r, 1000 * retries))
      const s = await uploadStatus(url, f)
      if (s.state === 'done') return s.file
      if (s.state === 'expired') throw new Error('El enlace de subida venció', { cause: e })
      start = s.received
      continue
    }
    if (res.ok) {
      onProgress(total)
      return parseFile(await res.json())
    }
    if (res.status !== 308) {
      if (res.status === 404 || res.status === 410) throw new Error('El enlace de subida venció')
      throw new Error(`Drive respondió ${res.status}`)
    }
    const confirmed = res.headers.get('Range')
    start = confirmed ? receivedFrom(confirmed) : end
    retries = 0
    onProgress(start)
  }
}
