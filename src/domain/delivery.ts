import type { Consultation } from './consultation'

/** Qué se supo del informe después de enviarlo (#125, ADR 0019). */
export interface Delivery {
  /**
   * respondida: el paciente contestó el correo; rebotada: la dirección no lo recibió;
   * confirmada: el médico lo marcó a mano (le avisaron por teléfono, por ejemplo).
   */
  state: 'respondida' | 'rebotada' | 'confirmada'
  at: string
}

/** Un mensaje de la conversación del informe, sin su texto. */
export interface ThreadMessage {
  /** Para pedir después el texto de una respuesta (#139). */
  id?: string
  /** Hora de Gmail (ISO). */
  at: string
  /** automatico: "fuera de la oficina", aviso de demora y similares; no prueba que alguien lo leyó. */
  kind: 'propio' | 'respuesta' | 'rebote' | 'automatico'
}

/** Lo que contestó el paciente (ADR 0021). Se muestra y no se guarda. */
export interface Reply {
  /** Conversación donde está, para abrirla en Gmail. */
  thread: string
  at: string
  /** Dirección desde donde contestó. */
  from: string
  /** Texto escrito por alguien de afuera: nunca mostrarlo como HTML. */
  text: string
  attachments: number
}

/**
 * Resultado del último envío. Todo se compara con la hora de Gmail de ese envío, no con el reloj del
 * PC. `earlier`: conversaciones de envíos anteriores del mismo informe; contestar una de ellas después
 * del reenvío también cuenta, pero un rebote de la dirección antigua no.
 */
export function deliveryOf(last: ThreadMessage[], earlier: ThreadMessage[] = []): Delivery | undefined {
  const sentAt = last.find((m) => m.kind === 'propio')?.at
  if (!sentAt) return undefined
  const first = (list: ThreadMessage[], kind: ThreadMessage['kind']) =>
    list
      .filter((m) => m.kind === kind && m.at >= sentAt)
      .map((m) => m.at)
      .sort()[0]
  const replied = first([...last, ...earlier], 'respuesta')
  if (replied) return { state: 'respondida', at: replied }
  const bounced = first(last, 'rebote')
  return bounced ? { state: 'rebotada', at: bounced } : undefined
}

/** El paciente lo tiene: contestó o el médico lo confirmó. */
export const isReceived = (c: Consultation) =>
  c.delivery?.state === 'respondida' || c.delivery?.state === 'confirmada'

/** Días completos desde el envío. */
export const daysSince = (iso: string, now = new Date()) =>
  Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 86_400_000))
