import type { MailLogo } from '../domain/mailSignature'
import { logoBytes, type PdfDesign } from '../domain/pdfDesign'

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

/** Tamaño máximo del logo en la firma del correo, en píxeles de pantalla. */
const MAIL_LOGO = { w: 150, h: 76 }

/**
 * Logo del diseño para la firma del correo (#126), al doble de resolución. Va sobre el fondo para el que
 * fue hecho (el color del centro si el encabezado es una franja; si no, blanco), así se ve bien aunque el
 * programa de correo use fondo oscuro. Si no se puede leer, la firma va sin logo.
 */
export async function mailLogo(design: PdfDesign): Promise<MailLogo | undefined> {
  const data = design.logo && logoBytes(design.logo)
  if (!data) return undefined
  try {
    const bitmap = await createImageBitmap(
      new Blob([data.bytes as BlobPart], { type: data.format === 'png' ? 'image/png' : 'image/jpeg' }),
    )
    const band = design.headerStyle === 'franja'
    const pad = band ? 10 : 0
    const scale = Math.min((MAIL_LOGO.w - 2 * pad) / bitmap.width, (MAIL_LOGO.h - 2 * pad) / bitmap.height)
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = (w + 2 * pad) * 2
    canvas.height = (h + 2 * pad) * 2
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    ctx.fillStyle = band ? design.colors.primary : '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, pad * 2, pad * 2, w * 2, h * 2)
    return { dataUrl: canvas.toDataURL('image/png'), width: w + 2 * pad, height: h + 2 * pad }
  } catch {
    return undefined
  }
}
