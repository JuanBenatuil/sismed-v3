import type { CloudPort } from '../../ports/CloudPort'

/** Nube simulada en memoria (Drive falso) para tests. */
export class MemoryCloud implements CloudPort {
  folders = new Map<string, string>() // ruta → id
  files = new Map<string, { folderId: string; name: string; content: Blob }>()
  appFiles = new Map<string, string>()
  /** Si se define, cada llamada lanza este error (simula sin red o token vencido). */
  fail?: () => Error
  private n = 0

  private check() {
    if (this.fail) throw this.fail()
  }
  async ensureFolder(path: string[]) {
    this.check()
    let id = ''
    for (let i = 1; i <= path.length; i++) {
      const key = path.slice(0, i).join('/')
      id = this.folders.get(key) ?? `folder-${++this.n}`
      this.folders.set(key, id)
    }
    return id
  }
  async putFile(folderId: string, name: string, content: Blob, existingId?: string) {
    this.check()
    const id = existingId && this.files.has(existingId) ? existingId : `file-${++this.n}`
    this.files.set(id, { folderId, name, content })
    return id
  }
  async readAppFile(name: string) {
    this.check()
    return this.appFiles.get(name)
  }
  async writeAppFile(name: string, content: string) {
    this.check()
    this.appFiles.set(name, content)
  }

  /** Para tests: rutas visibles de los archivos subidos. */
  paths() {
    const byId = new Map([...this.folders].map(([path, id]) => [id, path]))
    return [...this.files.values()].map((f) => `${byId.get(f.folderId)}/${f.name}`).sort()
  }
}
