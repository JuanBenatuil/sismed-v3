/**
 * Compresión de videos antes de subirlos (ADR 0015). Se hace en el propio dispositivo con WebCodecs
 * (mediabunny): H.264 en MP4, 30 fps como máximo y 720p como máximo. Para ver el video de un
 * paciente alcanza de sobra y pesa 5-10 veces menos, así cuesta menos subirlo a Drive.
 * Nunca bloquea: si algo falla o el resultado no pesa menos, se sube el original.
 */
export const VIDEO_PROFILE = {
  maxFps: 30,
  maxHeight: 720,
  /** Bits por segundo del video (≈ 19 MB por minuto). */
  bitrate: 2_500_000,
  /** No vale la pena recomprimir lo que ya es chico. */
  skipBelowBytes: 8 * 1024 * 1024,
}

export function isVideo(file: Blob & { name?: string }) {
  return file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(file.name ?? '')
}

/** Alto de salida: el del original si ya es chico (nunca se agranda), si no el tope. */
export function targetHeight(height: number) {
  return Math.min(height, VIDEO_PROFILE.maxHeight)
}

export interface CompressResult {
  blob: Blob
  /** true si se recomprimió; false si se devuelve el original. */
  compressed: boolean
}

/** Devuelve el video comprimido, o el original si no se puede o no conviene. `onProgress`: 0 a 1. */
export async function compressVideo(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<CompressResult> {
  const original = { blob: file as Blob, compressed: false }
  if (file.size < VIDEO_PROFILE.skipBelowBytes) return original
  try {
    if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return original
    const mb = await import('mediabunny')
    if (!(await mb.canEncode('avc'))) return original
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS })
    try {
      const track = await input.getPrimaryVideoTrack()
      if (!track) return original
      const output = new mb.Output({ format: new mb.Mp4OutputFormat(), target: new mb.BufferTarget() })
      const conversion = await mb.Conversion.init({
        input,
        output,
        video: {
          codec: 'avc',
          bitrate: VIDEO_PROFILE.bitrate,
          frameRate: VIDEO_PROFILE.maxFps,
          ...(track.displayHeight > VIDEO_PROFILE.maxHeight
            ? { height: targetHeight(track.displayHeight) }
            : {}),
        },
      })
      if (!conversion.isValid) return original
      conversion.onProgress = (p) => onProgress?.(p)
      await conversion.execute()
      const buffer = (output.target as InstanceType<typeof mb.BufferTarget>).buffer
      if (!buffer || buffer.byteLength === 0 || buffer.byteLength >= file.size) return original
      return { blob: new Blob([buffer], { type: 'video/mp4' }), compressed: true }
    } finally {
      input.dispose()
    }
  } catch {
    return original
  }
}
