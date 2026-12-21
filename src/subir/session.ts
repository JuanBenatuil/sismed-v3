/** Solo se aceptan sesiones de subida de Google: el enlace no puede mandar el video a otro lado. */
const ALLOWED = 'https://www.googleapis.com/upload/drive/'

export const MAX_BYTES = 1024 * 1024 * 1024

/** URL de la sesión que viene después del # (nunca llega a un servidor). */
export function sessionFromHash(hash: string) {
  try {
    const url = decodeURIComponent(hash.replace(/^#/, ''))
    return url.startsWith(ALLOWED) ? url : undefined
  } catch {
    return undefined
  }
}
