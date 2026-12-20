import type { OutboxItem, SyncStatePort } from '../../ports/SyncStatePort'

/** Bandeja de salida en memoria, para tests. */
export class MemorySyncState implements SyncStatePort {
  items = new Map<string, OutboxItem>()
  remote = new Map<string, string>()

  async enqueue(item: Omit<OutboxItem, 'attempts'>) {
    this.items.set(item.key, { ...item, attempts: 0 })
  }
  async list() {
    return [...this.items.values()].sort((a, b) => a.at.localeCompare(b.at))
  }
  async done(key: string, at: string) {
    if (this.items.get(key)?.at !== at) return false
    this.items.delete(key)
    return true
  }
  async failed(key: string, error: string) {
    const it = this.items.get(key)
    if (it) this.items.set(key, { ...it, attempts: it.attempts + 1, error })
  }
  async getRemoteId(key: string) {
    return this.remote.get(key)
  }
  async setRemoteId(key: string, id: string) {
    this.remote.set(key, id)
  }
}
