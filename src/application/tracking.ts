import { isDiscarded, type Consultation } from '../domain/consultation'
import { deliveryOf, type Reply } from '../domain/delivery'
import type { MailPort } from '../ports/MailPort'
import type { StoragePort } from '../ports/StoragePort'
import { inOrder } from './consultations'
import { withPatients, type ConsultationItem } from './inicio'

/** Hasta cuándo se sigue un informe enviado (#125). */
export const TRACK_DAYS = 30
/**
 * Conversaciones que se leen por pasada. Cada una cuesta 40 unidades de las 6.000 por minuto que da
 * Gmail: así una pasada usa un tercio y siempre queda lugar para enviar correos.
 */
export const TRACK_BATCH = 50
const AT_ONCE = 4

const sinceTracked = (now: Date) => new Date(now.getTime() - TRACK_DAYS * 86_400_000).toISOString()

/** Informes del perfil enviados en los últimos 30 días, el último primero. */
export async function sentReports(
  store: StoragePort,
  profileId: string | undefined,
  now = new Date(),
): Promise<ConsultationItem[]> {
  // Las que están en la papelera no se siguen (#127).
  const sent = (await store.listSentConsultations(sinceTracked(now))).filter((c) => !isDiscarded(c))
  return withPatients(store, sent, profileId)
}

/** Guarda lo que se supo de un envío, si entretanto no se reenvió ni se marcó otra cosa. */
function saveDelivery(store: StoragePort, seen: Consultation, delivery: Consultation['delivery']) {
  return inOrder(seen.id, async () => {
    const c = await store.getConsultation(seen.id)
    if (!c || c.sentAt !== seen.sentAt || c.delivery?.state !== seen.delivery?.state) return false
    const { delivery: _old, ...rest } = c
    // Sin tocar updatedAt: saber que respondieron no puede ganarle a lo escrito en otro PC.
    await store.saveConsultation(delivery ? { ...rest, delivery } : rest)
    return true
  })
}

/** El médico confirma a mano que el paciente lo recibió. */
export const confirmReceived = (store: StoragePort, c: Consultation, now = new Date()) =>
  saveDelivery(store, c, { state: 'confirmada', at: now.toISOString() })

/** Deshace la marca a mano. */
export const undoReceived = (store: StoragePort, c: Consultation) => saveDelivery(store, c, undefined)

/**
 * Busca respuestas y rebotes de los informes sin novedad. `checked` recuerda cuándo se miró cada uno:
 * si son más de los que caben en una pasada, siguen los que llevan más tiempo sin mirarse.
 */
export async function checkDeliveries(
  store: StoragePort,
  mail: MailPort,
  checked: Map<string, number>,
  now = new Date(),
) {
  const readThread = mail.readThread?.bind(mail)
  if (!readThread) return 0
  const waiting = (await store.listSentConsultations(sinceTracked(now)))
    .filter((c) => !c.delivery && c.mailThreads?.length && !isDiscarded(c))
    .sort((a, b) => (checked.get(a.id) ?? 0) - (checked.get(b.id) ?? 0))
    .slice(0, TRACK_BATCH)
  let found = 0
  const one = async (c: Consultation) => {
    const [last, ...earlier] = [...c.mailThreads!].reverse()
    const delivery = deliveryOf(
      await readThread(last),
      (await Promise.all(earlier.map((id) => readThread(id)))).flat(),
    )
    checked.set(c.id, now.getTime())
    if (delivery && (await saveDelivery(store, c, delivery))) found++
  }
  for (let i = 0; i < waiting.length; i += AT_ONCE) await Promise.all(waiting.slice(i, i + AT_ONCE).map(one))
  return found
}

/** Respuestas que se muestran de un informe. */
const REPLIES_MAX = 10

/**
 * Lo que contestó el paciente, lo último primero (ADR 0021). El permiso deja leer todo el correo: aquí solo
 * se pide el texto de las respuestas a este informe, nunca el de otros mensajes.
 */
export async function readReplies(mail: MailPort, c: Consultation): Promise<Reply[]> {
  const threads = await Promise.all((c.mailThreads ?? []).map((id) => mail.readThread!(id)))
  const replies = threads
    .flat()
    .filter((m) => m.kind === 'respuesta' && m.id)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, REPLIES_MAX)
  const read = await Promise.all(replies.map((m) => mail.readReply!(m.id!)))
  return read.filter((r) => r !== undefined)
}
