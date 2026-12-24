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

/** Correo MIME (RFC 5322) con texto y un adjunto, listo para Gmail. */
export async function buildMime(mail: OutgoingMail, boundary = `sismed-${crypto.randomUUID()}`) {
  const file = mail.attachment
  const name = oneLine(file.name).replace(/"/g, '')
  const content = b64(new Uint8Array(await file.content.arrayBuffer()))
  return [
    `To: ${oneLine(mail.to)}`,
    `Subject: ${subjectHeader(oneLine(mail.subject))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(utf8(mail.text.replace(/\r?\n/g, '\r\n'))),
    `--${boundary}`,
    `Content-Type: ${file.content.type || 'application/pdf'}; name="${word(name)}"`,
    `Content-Disposition: attachment; filename="${word(name)}"`,
    'Content-Transfer-Encoding: base64',
    '',
    wrap(content),
    `--${boundary}--`,
    '',
  ].join('\r\n')
}
