export interface OutgoingMail {
  to: string
  subject: string
  text: string
  attachment: { name: string; content: Blob }
}

/** Envío de correo desde la cuenta del médico (ADR 0005). */
export interface MailPort {
  send(mail: OutgoingMail): Promise<void>
}
