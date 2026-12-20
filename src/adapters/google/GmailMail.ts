import { NeedsReconnect } from '../../ports/CloudPort'
import type { MailPort, OutgoingMail } from '../../ports/MailPort'
import { buildMime } from './mime'

const SEND = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media'

/** Envía desde la cuenta Google conectada (scope `gmail.send`, ADR 0005). Adjuntos hasta 35 MB. */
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
      headers: { Authorization: `Bearer ${this.token()}`, 'Content-Type': 'message/rfc822' },
      body: await buildMime(mail),
    })
    if (res.status === 401) {
      this.onUnauthorized()
      throw new NeedsReconnect()
    }
    if (res.status === 403)
      throw new Error('Falta el permiso para enviar correos: vuelve a conectar la cuenta')
    if (!res.ok) throw new Error(`Gmail respondió ${res.status}`)
  }
}
