import { LOGO_CID } from '../../domain/mailSignature'
import type { OutgoingMail } from '../../ports/MailPort'

function b64(bytes: Uint8Array) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}
const wrap = (s: string) => s.replace(/.{1,76}/g, '$&\r\n')
const utf8 = (s: string) => b64(new TextEncoder().encode(s))
/** Encabezado con tildes (RFC 2047). */
const word64 = (s: string) => `=?UTF-8?B?${utf8(s)}?=`
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : word64(s))
/** Asunto con tildes, en trozos de menos de 75 caracteres como pide la RFC 2047 (ahora lo escribe el médico, #120). */
function subjectHeader(s: string) {
  if (/^[\x20-\x7e]*$/.test(s)) return s
  // Una letra ocupa a lo más 4 bytes: 11 letras dan 60 caracteres en base64, sin cortar ninguna.
  return (s.match(/.{1,11}/gu) ?? []).map(word64).join('\r\n ')
}
/** Sin saltos de línea: evita inyectar encabezados. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

/** Una parte del correo en base64. */
const part = (headers: string[], content: string) =>
  [...headers, 'Content-Transfer-Encoding: base64', '', wrap(content)].join('\r\n')
const multipart = (kind: string, boundary: string, parts: string[]) =>
  [
    `Content-Type: multipart/${kind}; boundary="${boundary}"`,
    '',
    ...parts.flatMap((p) => [`--${boundary}`, p]),
    `--${boundary}--`,
    '',
  ].join('\r\n')
const textPart = (type: 'plain' | 'html', s: string) =>
  part([`Content-Type: text/${type}; charset="UTF-8"`], utf8(s.replace(/\r?\n/g, '\r\n')))

/** El cuerpo: solo texto o, con firma (#126), texto y HTML a elección del programa, con su logo dentro. */
function bodyPart(mail: OutgoingMail, boundary: string) {
  const text = textPart('plain', mail.text)
  if (!mail.html) return text
  // Los límites no pueden empezar igual que el de afuera: por eso la letra va adelante.
  const both = multipart('alternative', `a-${boundary}`, [text, textPart('html', mail.html)])
  const logo = mail.logo?.match(/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/)
  if (!logo) return both
  const image = part(
    [`Content-Type: ${logo[1]}`, `Content-ID: <${LOGO_CID}>`, 'Content-Disposition: inline'],
    logo[2],
  )
  return multipart('related', `r-${boundary}`, [both, image])
}

/** Correo MIME (RFC 5322) con su cuerpo y un adjunto, listo para Gmail. */
export async function buildMime(mail: OutgoingMail, boundary = `sismed-${crypto.randomUUID()}`) {
  const file = mail.attachment
  const name = oneLine(file.name).replace(/"/g, '')
  const pdf = part(
    [
      `Content-Type: ${file.content.type || 'application/pdf'}; name="${word(name)}"`,
      `Content-Disposition: attachment; filename="${word(name)}"`,
    ],
    b64(new Uint8Array(await file.content.arrayBuffer())),
  )
  return [
    `To: ${oneLine(mail.to)}`,
    `Subject: ${subjectHeader(oneLine(mail.subject))}`,
    'MIME-Version: 1.0',
    multipart('mixed', boundary, [bodyPart(mail, boundary), pdf]),
  ].join('\r\n')
}
