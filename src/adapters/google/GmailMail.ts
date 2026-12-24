import { NeedsReconnect } from '../../ports/CloudPort'
import type { MailPort, OutgoingMail } from '../../ports/MailPort'
import type { Reply, ThreadMessage } from '../../domain/delivery'
import { buildMime } from './mime'
import { replyText, type MailPart } from './replyText'

// El endpoint /upload no acepta llamadas desde el navegador (sin CORS): se usa el de JSON con `raw`.
const API = 'https://gmail.googleapis.com/gmail/v1/users/me'
const SEND = `${API}/messages/send`
/** Encabezados que distinguen una respuesta de un rebote o de un correo automático. */
const HEADERS = [
  'From',
  'Subject',
  'Content-Type',
  'Auto-Submitted',
  'Precedence',
  'X-Autoreply',
  'X-Autorespond',
  'X-Failed-Recipients',
]
const THREAD_QUERY = new URLSearchParams([
  ['format', 'metadata'],
  ...HEADERS.map((h) => ['metadataHeaders', h]),
]).toString()

/** Sin respuesta en este tiempo se da por perdida (#133). Amplio: el PDF va dentro del correo. */
const SEND_MS = 5 * 60_000
const READ_MS = 60_000

type GmailMessage = {
  id?: string
  threadId?: string
  internalDate: string
  labelIds?: string[]
  payload?: MailPart
}

const headersOf = (m: GmailMessage) =>
  new Map((m.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value]))
/** La dirección de "Nombre <correo>". */
const addressOf = (from: string) => (from.match(/<([^>]*)>\s*$/)?.[1] ?? from).trim()
const timeOf = (m: GmailMessage) => new Date(Number(m.internalDate)).toISOString()

/** Qué es un mensaje de la conversación, mirando solo etiquetas y encabezados. */
export function kindOf(m: GmailMessage): ThreadMessage['kind'] {
  if (m.labelIds?.some((l) => l === 'SENT' || l === 'DRAFT')) return 'propio'
  const headers = headersOf(m)
  const get = (name: string) => headers.get(name) ?? ''
  const address = addressOf(get('from'))
  const failed =
    headers.has('x-failed-recipients') ||
    /^(mailer-daemon|postmaster)@/i.test(address) ||
    /report-type="?delivery-status/i.test(get('content-type'))
  // "Todavía no se entrega, se sigue intentando": aún puede llegar.
  if (failed)
    return /\bdelay|incomplete|retras|demora|incompleta/i.test(get('subject')) ? 'automatico' : 'rebote'
  const automatic =
    /^auto-/i.test(get('auto-submitted').trim()) ||
    /^(auto_reply|bulk|junk)/i.test(get('precedence').trim()) ||
    headers.has('x-autoreply') ||
    headers.has('x-autorespond') ||
    /report-type="?disposition-notification/i.test(get('content-type')) ||
    /^(no-?reply|do-?not-?reply)@/i.test(address)
  return automatic ? 'automatico' : 'respuesta'
}

/** El MIME ya es ASCII (partes en base64): se pasa a base64url como pide Gmail. */
function base64url(ascii: string) {
  return btoa(ascii).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Envía desde la cuenta Google conectada (scope `gmail.send`, ADR 0005). */
export class GmailMail implements MailPort {
  private token: () => string
  private onUnauthorized: () => void
  private fetch: typeof fetch

  constructor(
    token: () => string,
    onUnauthorized: () => void = () => {},
    f: typeof fetch = fetch.bind(globalThis),
  ) {
    this.token = token
    this.onUnauthorized = onUnauthorized
    this.fetch = f
  }

  async send(mail: OutgoingMail) {
    const res = await this.fetch(SEND, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: base64url(await buildMime(mail)) }),
      signal: AbortSignal.timeout(SEND_MS),
    }).catch(() => {
      throw new Error('Gmail no responde. Revisa la conexión a internet.')
    })
    if (res.status === 401) {
      this.onUnauthorized()
      throw new NeedsReconnect()
    }
    if (res.status === 403)
      throw new Error('Falta el permiso para enviar correos: vuelve a conectar la cuenta')
    if (res.status === 413) throw new Error('El PDF es demasiado grande para enviarlo por correo')
    if (!res.ok) throw new Error(`Gmail respondió ${res.status}`)
    // El correo ya salió: si la respuesta viene rara, solo se pierde el seguimiento.
    const sent = (await res.json().catch(() => ({}))) as { threadId?: string }
    return { threadId: sent.threadId }
  }

  /** Con el permiso `gmail.metadata` (ADR 0019): Gmail no entrega el texto de los mensajes. */
  async readThread(threadId: string): Promise<ThreadMessage[]> {
    const thread = await this.read<{ messages?: GmailMessage[] }>(
      `threads/${encodeURIComponent(threadId)}?${THREAD_QUERY}`,
    )
    return (thread?.messages ?? []).map((m) => ({ id: m.id, at: timeOf(m), kind: kindOf(m) }))
  }

  /** Con el permiso `gmail.readonly` y sin `gmail.metadata` en el mismo acceso (ADR 0021). */
  async readReply(messageId: string): Promise<Reply | undefined> {
    const m = await this.read<GmailMessage>(`messages/${encodeURIComponent(messageId)}?format=full`)
    if (!m) return undefined
    const from = addressOf(headersOf(m).get('from') ?? '')
    return { thread: m.threadId ?? '', at: timeOf(m), from, ...replyText(m.payload ?? {}) }
  }

  threadUrl(threadId: string, email: string) {
    return `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#all/${encodeURIComponent(threadId)}`
  }

  /** Lee de Gmail; nada si ya no existe: lo borró el médico o es de otra cuenta. */
  private async read<T>(path: string): Promise<T | undefined> {
    const res = await this.fetch(`${API}/${path}`, {
      headers: { Authorization: `Bearer ${this.token()}` },
      signal: AbortSignal.timeout(READ_MS),
    })
    if (res.status === 401) {
      this.onUnauthorized()
      throw new NeedsReconnect()
    }
    if (res.status === 404) return undefined
    if (!res.ok) throw new Error(`Gmail respondió ${res.status}`)
    return (await res.json()) as T
  }
}
