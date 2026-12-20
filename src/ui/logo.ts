import { LOGO_MAX_CHARS } from '../domain/letterhead'

const MAX_SIDE = 600

/** Achica el logo elegido y lo devuelve como data URL (PNG si traía transparencia, si no JPEG). */
export async function logoToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Elige una imagen (PNG o JPG).')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('No se pudo leer la imagen.')
  })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')!
  const png = file.type === 'image/png'
  if (!png) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  let url = png ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)
  if (url.length > LOGO_MAX_CHARS) url = canvas.toDataURL('image/jpeg', 0.85)
  if (url.length > LOGO_MAX_CHARS) throw new Error('La imagen es demasiado pesada.')
  return url
}
