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
  send(mail: OutgoingMail): Promise<void>
}
