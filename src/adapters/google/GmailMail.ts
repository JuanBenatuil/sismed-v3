import { NeedsReconnect } from '../../ports/CloudPort'
import type { MailPort, OutgoingMail } from '../../ports/MailPort'
import { buildMime } from './mime'

// El endpoint /upload no acepta llamadas desde el navegador (sin CORS): se usa el de JSON con `raw`.
const SEND = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'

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
    })
    if (res.status === 401) {
      this.onUnauthorized()
      throw new NeedsReconnect()
    }
    if (res.status === 403)
      throw new Error('Falta el permiso para enviar correos: vuelve a conectar la cuenta')
    if (res.status === 413) throw new Error('El PDF es demasiado grande para enviarlo por correo')
    if (!res.ok) throw new Error(`Gmail respondió ${res.status}`)
  }
}
