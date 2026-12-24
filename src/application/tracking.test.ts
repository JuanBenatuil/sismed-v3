import { describe, expect, it } from 'vitest'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import type { ThreadMessage } from '../domain/delivery'
import type { MailPort } from '../ports/MailPort'
import { makeConsultation, makePatient } from '../test/storageContract'
import {
  checkDeliveries,
  confirmReceived,
  readReplies,
  sentReports,
  TRACK_BATCH,
  undoReceived,
} from './tracking'

const now = new Date('2026-12-24T12:00:00.000Z')
const sentAt = '2026-12-20T12:00:00.000Z'
const own: ThreadMessage = { kind: 'propio', at: sentAt }
const reply: ThreadMessage = { kind: 'respuesta', at: '2026-12-21T09:00:00.000Z' }

const mailWith = (threads: Record<string, ThreadMessage[]>, read: string[] = []): MailPort => ({
  send: async () => {},
  readThread: async (id) => {
    read.push(id)
    return threads[id] ?? []
  },
})

describe('seguimiento de informes enviados (#125)', () => {
  it('guarda la respuesta sin cambiar la hora de edición y no la vuelve a buscar', async () => {
    const store = new MemoryStorage()
    const c = makeConsultation('p1', { sentAt, mailThreads: ['t1'] })
    await store.saveConsultation(c)
    const read: string[] = []
    const mail = mailWith({ t1: [own, reply] }, read)
    expect(await checkDeliveries(store, mail, new Map(), now)).toBe(1)
    expect(await store.getConsultation(c.id)).toEqual({
      ...c,
      delivery: { state: 'respondida', at: reply.at },
    })
    await checkDeliveries(store, mail, new Map(), now)
    expect(read).toEqual(['t1'])
  })

  it('si se reenvió mientras se leía Gmail, no guarda lo del envío anterior', async () => {
    const store = new MemoryStorage()
    const c = makeConsultation('p1', { sentAt, mailThreads: ['t1'] })
    await store.saveConsultation(c)
    const resent = { ...c, sentAt: '2026-12-24T11:00:00.000Z', mailThreads: ['t1', 't2'] }
    const mail: MailPort = {
      send: async () => {},
      readThread: async () => {
        await store.saveConsultation(resent)
        return [own, reply]
      },
    }
    expect(await checkDeliveries(store, mail, new Map(), now)).toBe(0)
    expect(await store.getConsultation(c.id)).toEqual(resent)
  })

  it('no mira los antiguos ni los sin conversación, y reparte los que no caben en una pasada', async () => {
    const store = new MemoryStorage()
    await store.saveConsultation(makeConsultation('p1', { sentAt }))
    await store.saveConsultation(
      makeConsultation('p1', { sentAt: '2026-10-01T12:00:00.000Z', mailThreads: ['viejo'] }),
    )
    for (let i = 0; i < TRACK_BATCH + 5; i++)
      await store.saveConsultation(makeConsultation('p1', { sentAt, mailThreads: [`t${i}`] }))
    const read: string[] = []
    const checked = new Map<string, number>()
    await checkDeliveries(store, mailWith({}, read), checked, now)
    expect(read).toHaveLength(TRACK_BATCH)
    await checkDeliveries(store, mailWith({}, read), checked, new Date(now.getTime() + 1000))
    expect(new Set(read).size).toBe(TRACK_BATCH + 5)
    expect(read).not.toContain('viejo')
  })

  it('se marca y se desmarca a mano', async () => {
    const store = new MemoryStorage()
    const p = makePatient({ profileId: 'yo' })
    await store.savePatient(p)
    const c = makeConsultation(p.id, { sentAt })
    await store.saveConsultation(c)
    await confirmReceived(store, c, now)
    const [{ consultation }] = await sentReports(store, 'yo', now)
    expect(consultation.delivery).toEqual({ state: 'confirmada', at: now.toISOString() })
    await undoReceived(store, consultation)
    expect(await store.getConsultation(c.id)).toEqual(c)
    expect(await sentReports(store, 'otro', now)).toEqual([])
  })

  it('baja el texto solo de las respuestas a ese informe, la última primero (#139)', async () => {
    const asked: string[] = []
    const later = { ...reply, at: '2026-12-22T09:00:00.000Z' }
    const mail: MailPort = {
      ...mailWith({
        t1: [
          { ...own, id: 'mío' },
          { ...reply, id: 'r1' },
          { ...reply, kind: 'automatico', id: 'auto' },
        ],
        t2: [
          { ...own, kind: 'rebote', id: 'rebote' },
          { ...later, id: 'r2' },
          { ...later, id: 'borrada' },
        ],
      }),
      readReply: async (id) => {
        asked.push(id)
        return id === 'borrada' ? undefined : { thread: 't', at: '', from: '', text: id, attachments: 0 }
      },
    }
    const c = makeConsultation('p1', { sentAt, mailThreads: ['t1', 't2'] })
    expect((await readReplies(mail, c)).map((r) => r.text)).toEqual(['r2', 'r1'])
    expect(asked.sort()).toEqual(['borrada', 'r1', 'r2'])
  })
})
