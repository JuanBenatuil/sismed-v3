import type { Attachment } from './consultation'
import { attachmentsText } from './consultation'
import type { Letterhead } from './letterhead'
import type { PdfDesign } from './pdfDesign'

/** Logo listo para el correo: ya con su fondo, y el tamaño en que se muestra. */
export interface MailLogo {
  dataUrl: string
  width: number
  height: number
}

/** Cómo se nombra el logo dentro del correo (`cid:`). */
export const LOGO_CID = 'logo@sismed'

/** Firma al pie del correo (#126): datos del perfil y colores del diseño del PDF. */
export interface MailSignature {
  letterhead: Letterhead
  colors: Pick<PdfDesign['colors'], 'primary' | 'accent'>
  logo?: MailLogo
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Direcciones web escritas en el mensaje: con http(s) o empezando por "www.". */
const URL_IN_TEXT = /(\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+)/gi
/** Signos que cierran la frase y no son parte de la dirección. */
const AFTER_URL = /[.,;:!?'’”)\]}]+$/

/** El mensaje como HTML, con sus direcciones como enlaces: no todos los programas de correo los ponen solos. */
function linked(text: string): string {
  return text
    .split(URL_IN_TEXT)
    .map((part, i) => {
      if (i % 2 === 0) return esc(part)
      const url = part.replace(AFTER_URL, '')
      const href = /^www\./i.test(url) ? `https://${url}` : url
      return `<a href="${esc(href)}">${esc(url)}</a>${esc(part.slice(url.length))}`
    })
    .join('')
}

/** Dirección en una línea; teléfono y correo en otra. */
const contactLines = ({ address, phone, email }: Letterhead) =>
  [address, [phone, email].filter(Boolean).join(' · ')].filter(Boolean)

/**
 * Quita del final del mensaje lo que la firma ya dice ("Dra. Ana Pérez", "Especialidad · Teléfono"),
 * para que no salga dos veces.
 */
export function withoutClosing(text: string, l: Letterhead): string {
  const said = new Set([l.name, l.specialty, l.address, l.phone, l.email].filter(Boolean))
  const lines = text.trimEnd().split('\n')
  const repeated = (line: string) => {
    const parts = line.split(/[·|]/).map((p) => p.trim())
    return parts.some(Boolean) && parts.every((p) => !p || said.has(p))
  }
  let end = lines.length
  while (end && repeated(lines[end - 1])) end--
  return lines.slice(0, end).join('\n').trimEnd()
}

const FONT = 'font-family:Arial,Helvetica,sans-serif;'

/** Botón para opinar sobre la atención (#137). */
export interface MailReview {
  link: string
  color: string
}

export const REVIEW_LABEL = 'Deje su opinión'

/** La despedida y lo que la sigue (nombre, especialidad): el botón va justo antes. */
const CLOSING =
  /\n[^\S\n]*(?:saludos|un saludo|atentamente|atte\b|cordialmente|se despide)[^\n]{0,40}(?:\n[^\n]*){0,3}$/i

// Tabla con fondo y no una imagen: se ve aunque el programa de correo las bloquee.
const buttonHtml = ({ link, color }: MailReview) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0"><tr>` +
  `<td bgcolor="${color}" style="background:${color};border-radius:6px">` +
  `<a href="${esc(link)}" style="${FONT}display:inline-block;padding:11px 22px;font-size:14px;font-weight:bold;` +
  `color:#ffffff;text-decoration:none">${REVIEW_LABEL}</a></td></tr></table>`

function signatureHtml({ letterhead: l, colors, logo }: MailSignature): string {
  const data = [
    l.name && `<div style="font-size:15px;font-weight:bold;color:${colors.primary}">${esc(l.name)}</div>`,
    l.specialty && `<div style="font-size:13px;color:#555555;padding-top:2px">${esc(l.specialty)}</div>`,
    contactLines(l).length &&
      `<div style="font-size:13px;line-height:1.6;color:#555555;padding-top:6px">${contactLines(l).map(esc).join('<br>')}</div>`,
  ]
    .filter(Boolean)
    .join('')
  if (!logo)
    return `<div style="${FONT}margin-top:16px;padding-top:12px;border-top:1px solid #dddddd">${data}</div>`
  // Tabla y no flex: es lo que Outlook entiende.
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr>` +
    `<td style="padding-right:16px;border-right:2px solid ${colors.accent};vertical-align:middle">` +
    `<img src="cid:${LOGO_CID}" width="${logo.width}" height="${logo.height}" alt="" style="display:block;border:0"></td>` +
    `<td style="${FONT}padding-left:16px;vertical-align:middle">${data}</td></tr></table>`
  )
}

/** ¿Hay algo que poner en la firma? */
export const hasSignature = ({ letterhead: l, hasLogo }: { letterhead: Letterhead; hasLogo: boolean }) =>
  Boolean(l.name || l.specialty || contactLines(l).length || hasLogo)

/**
 * Cuerpo del correo que sale. Con firma, botón o un enlace en el mensaje, lleva HTML y, para los programas que
 * no lo muestran, lo mismo en texto. Los adjuntos grandes van al final como enlaces a Drive (#83).
 */
export function composeMail(
  message: string,
  signature?: MailSignature,
  attachments: Attachment[] = [],
  review?: MailReview,
): { text: string; html?: string } {
  const links = attachmentsText(attachments)
  const signed =
    signature && hasSignature({ ...signature, hasLogo: Boolean(signature.logo) }) ? signature : undefined
  // Sin firma, botón ni enlaces no hace falta HTML.
  if (!signed && !review && message.search(URL_IN_TEXT) < 0) return { text: message + links }
  const l = signed?.letterhead
  const body = l ? withoutClosing(message, l) : message
  // El botón parte el mensaje antes de la despedida; si no la hay, va al final.
  const at = review ? body.search(CLOSING) : -1
  const before = at < 0 ? body : body.slice(0, at).trimEnd()
  const after = at < 0 ? '' : body.slice(at).trimStart()
  let text = review ? [before, `${REVIEW_LABEL}: ${review.link}`, after].filter(Boolean).join('\n\n') : body
  if (l) {
    // Si el mensaje ya cerraba con el nombre, la firma ocupa su lugar; si no, va aparte.
    const gap = body === message.trimEnd() ? '\n\n' : '\n'
    text += gap + [l.name, l.specialty, ...contactLines(l)].filter(Boolean).join('\n')
  }
  text += links
  const items = attachments
    .map((a) =>
      /^https:\/\//.test(a.link)
        ? `<a href="${esc(a.link)}">${esc(a.name)}</a>`
        : esc(`${a.name}: ${a.link}`),
    )
    .join('<br>')
  const prose = (t: string) => linked(t).replace(/\n/g, '<br>')
  const html =
    '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"></head><body style="margin:0">' +
    `<div style="${FONT}font-size:15px;line-height:1.5;color:#222222">` +
    prose(before) +
    (review ? buttonHtml(review) + prose(after) : '') +
    '</div>' +
    (signed ? signatureHtml(signed) : '') +
    (items
      ? `<div style="${FONT}font-size:14px;line-height:1.6;color:#222222;margin-top:20px">Adjuntos:<br>${items}</div>`
      : '') +
    '</body></html>'
  return { text, html }
}
