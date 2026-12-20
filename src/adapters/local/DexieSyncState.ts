import Dexie, { type EntityTable } from 'dexie'
import type { OutboxItem, SyncStatePort } from '../../ports/SyncStatePort'

/** Bandeja de salida en IndexedDB, en una base aparte de los datos clínicos. */
export class DexieSyncState implements SyncStatePort {
  private db: Dexie & {
    outbox: EntityTable<OutboxItem, 'key'>
    remote: EntityTable<{ key: string; id: string }, 'key'>
  }

  constructor(name = 'sismed-sync') {
    this.db = new Dexie(name) as DexieSyncState['db']
    // v1. Para cambiar el esquema: agregar version(2), nunca editar la v1.
    this.db.version(1).stores({ outbox: 'key, at', remote: 'key' })
  }

  async enqueue(item: Omit<OutboxItem, 'attempts'>) {
    await this.db.outbox.put({ ...item, attempts: 0 })
  }
  list() {
    return this.db.outbox.orderBy('at').toArray()
  }
  async done(key: string, at: string) {
    return this.db.transaction('rw', this.db.outbox, async () => {
      if ((await this.db.outbox.get(key))?.at !== at) return false
      await this.db.outbox.delete(key)
      return true
    })
  }
  async failed(key: string, error: string) {
    await this.db.outbox
      .where('key')
      .equals(key)
      .modify((it) => {
        it.attempts++
        it.error = error
      })
  }
  async getRemoteId(key: string) {
    return (await this.db.remote.get(key))?.id
  }
  async setRemoteId(key: string, id: string) {
    await this.db.remote.put({ key, id })
  }

  close() {
    this.db.close()
  }
}
