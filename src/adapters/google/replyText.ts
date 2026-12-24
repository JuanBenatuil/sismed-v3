/** Parte de un mensaje como la entrega Gmail con `format=full`. */
export type MailPart = {
  mimeType?: string
  filename?: string
  headers?: { name: string; value: string }[]
  body?: { data?: string }
  parts?: MailPart[]
}

/** Una respuesta más larga se corta: el resto se ve en Gmail. */
export const REPLY_MAX = 5000
/** Lo que se alcanza a revisar de un mensaje enorme, para no congelar la pantalla. */
const READ_MAX = 200_000

const leaves = (p: MailPart): MailPart[] => (p.parts?.length ? p.parts.flatMap(leaves) : [p])

function decode({ headers, body }: MailPart) {
  const raw = atob((body?.data ?? '').replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
  const type = headers?.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? ''
  const charset = type.match(/charset="?([\w-]+)/i)?.[1] ?? 'windows-1252'
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    try {
      return new TextDecoder(charset).decode(bytes)
    } catch {
      return new TextDecoder('windows-1252').decode(bytes)
    }
  }
}

/** El texto de un HTML. `DOMParser` no ejecuta scripts ni descarga imágenes; de aquí solo sale texto. */
function htmlText(html: string, withQuoted: boolean) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const drop = 'head, style, script, noscript, template' + (withQuoted ? '' : ', blockquote, .gmail_quote')
  doc.querySelectorAll(drop).forEach((e) => e.remove())
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode())
    walker.currentNode.nodeValue = walker.currentNode.nodeValue!.replace(/[ \t\r\n]+/g, ' ')
  doc.querySelectorAll('br').forEach((e) => e.replaceWith('\n'))
  doc.querySelectorAll('p, div, li, tr, h1, h2, h3').forEach((e) => e.append('\n'))
  return doc.body.textContent ?? ''
}

const tidy = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** "El jue, 24 de dic… escribió:", que Gmail a veces parte en dos o tres líneas. */
function attributionAt(lines: string[], i: number) {
  if (!/^(El|On)\s/.test(lines[i])) return 0
  for (let n = 1; n <= 3; n++) {
    const joined = lines.slice(i, i + n).join(' ')
    if (joined.length < 400 && /\s(escribió|wrote):$/.test(joined)) return n
  }
  return 0
}

/** Desde aquí viene el correo original, sin marcar línea por línea (Outlook y celulares). */
function originalAt(lines: string[], i: number) {
  if (/^-{2,}\s*(mensaje original|original message)/i.test(lines[i])) return true
  return (
    /^\*?(De|From):/i.test(lines[i]) &&
    lines.slice(i + 1, i + 5).some((l) => /^\*?(Enviado|Enviado el|Sent|Fecha|Date):/i.test(l))
  )
}

/** Lo que el paciente escribió, sin el informe que cita debajo. */
export function withoutQuoted(text: string) {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
  const kept: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (originalAt(lines, i)) break
    const n = attributionAt(lines, i)
    if (n) {
      // Si lo citado no viene con ">", no hay cómo saber dónde termina: es todo lo que sigue.
      if (
        !lines
          .slice(i + n)
          .find(Boolean)
          ?.startsWith('>')
      )
        break
      i += n - 1
    } else if (!lines[i].startsWith('>')) kept.push(lines[i])
  }
  return tidy(kept.join('\n'))
}

/** Texto de una respuesta y cuántos archivos trae. Es texto de afuera: mostrarlo siempre como texto. */
export function replyText(payload: MailPart) {
  const all = leaves(payload)
  const attachments = all.filter((p) => p.filename).length
  const body = (type: string) =>
    all
      .filter((p) => !p.filename && p.mimeType === type && p.body?.data)
      .map((p) => decode(p).slice(0, READ_MAX))
      .join('\n')
  const plain = body('text/plain')
  const html = plain.trim() ? '' : body('text/html')
  const text = html
    ? withoutQuoted(htmlText(html, false)) || tidy(htmlText(html, true))
    : withoutQuoted(plain) || tidy(plain)
  return { text: text.length > REPLY_MAX ? `${text.slice(0, REPLY_MAX).trimEnd()}…` : text, attachments }
}
