import type { Reply, ThreadMessage } from '../domain/delivery'

export interface OutgoingMail {
  to: string
  subject: string
  text: string
  /** Lo mismo que `text` con la firma dibujada (#126). */
  html?: string
  /** Imagen de la firma (data URL); el HTML la usa como `cid:` + `LOGO_CID`. */
  logo?: string
  attachment: { name: string; content: Blob }
}

/** Envío de correo desde la cuenta del médico (ADR 0005). */
export interface MailPort {
  /** Devuelve la conversación donde quedó el correo, para saber después si lo respondieron (ADR 0019). */
  send(mail: OutgoingMail): Promise<{ threadId?: string } | void>
  /** Mensajes de una conversación, sin su texto. Vacío si ya no existe. Necesita el permiso de seguimiento. */
  readThread?(threadId: string): Promise<ThreadMessage[]>
  /** El texto de una respuesta, o nada si ya no existe. Necesita el permiso de lectura (ADR 0021). */
  readReply?(messageId: string): Promise<Reply | undefined>
  /** Dirección web de una conversación en el correo de la cuenta. */
  threadUrl?(threadId: string, email: string): string
}
