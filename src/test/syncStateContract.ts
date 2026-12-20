import { describe, expect, it } from 'vitest'
import type { SyncStatePort } from '../ports/SyncStatePort'

/** Batería que toda bandeja de salida debe pasar. */
export function syncStateContract(name: string, make: () => SyncStatePort) {
  describe(`SyncStatePort: ${name}`, () => {
    it('agrupa por clave y entrega lo más antiguo primero', async () => {
      const s = make()
      await s.enqueue({ key: 'consultation:b', kind: 'consultation', id: 'b', at: '2026-12-19T10:00:02Z' })
      await s.enqueue({ key: 'patient:a', kind: 'patient', id: 'a', at: '2026-12-19T10:00:01Z' })
      await s.enqueue({ key: 'consultation:b', kind: 'consultation', id: 'b', at: '2026-12-19T10:00:03Z' })
      expect((await s.list()).map((i) => i.key)).toEqual(['patient:a', 'consultation:b'])
    })

    it('no saca un elemento que cambió mientras se subía', async () => {
      const s = make()
      await s.enqueue({ key: 'patient:a', kind: 'patient', id: 'a', at: '2026-12-19T10:00:01Z' })
      await s.enqueue({ key: 'patient:a', kind: 'patient', id: 'a', at: '2026-12-19T10:00:05Z' })
      expect(await s.done('patient:a', '2026-12-19T10:00:01Z')).toBe(false)
      expect(await s.list()).toHaveLength(1)
      expect(await s.done('patient:a', '2026-12-19T10:00:05Z')).toBe(true)
      expect(await s.list()).toHaveLength(0)
    })

    it('solo uno puede sacar el mismo elemento (varias pestañas a la vez)', async () => {
      const s = make()
      await s.enqueue({ key: 'mail:a', kind: 'mail', id: 'a', at: '2026-12-19T10:00:01Z' })
      const claims = await Promise.all([1, 2, 3].map(() => s.done('mail:a', '2026-12-19T10:00:01Z')))
      expect(claims.filter(Boolean)).toHaveLength(1)
    })

    it('cuenta intentos fallidos y recuerda ids remotos', async () => {
      const s = make()
      await s.enqueue({
        key: 'pdf:c',
        kind: 'pdf',
        id: 'c',
        at: '2026-12-19T10:00:01Z',
        blob: new Blob(['x']),
      })
      await s.failed('pdf:c', 'Sin red')
      const [it1] = await s.list()
      expect(it1).toMatchObject({ attempts: 1, error: 'Sin red' })
      expect(await s.getRemoteId('file:x')).toBeUndefined()
      await s.setRemoteId('file:x', 'drive-1')
      expect(await s.getRemoteId('file:x')).toBe('drive-1')
    })
  })
}
