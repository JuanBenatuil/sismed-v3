/**
 * Convierte una imagen elegida por el médico (logo o firma) en un data URL chico para guardarlo en el
 * perfil. Se achica a un tamaño máximo y queda en PNG (mantiene la transparencia); si aun así pesa
 * demasiado, pasa a JPEG sobre fondo blanco.
 */
export async function imageToDataUrl(
  file: File,
  box: { w: number; h: number },
  maxChars: number,
): Promise<string> {
  if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error('La imagen debe ser PNG o JPG.')
  if (file.size > 10_000_000) throw new Error('La imagen es demasiado grande (máximo 10 MB).')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('No se pudo leer la imagen.')
  }
  const scale = Math.min(1, box.w / bitmap.width, box.h / bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo leer la imagen.')
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const png = canvas.toDataURL('image/png')
  if (png.length <= maxChars) return png
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const jpg = canvas.toDataURL('image/jpeg', 0.85)
  if (jpg.length <= maxChars) return jpg
  throw new Error('La imagen es demasiado pesada. Prueba con una más simple o recortada.')
}
