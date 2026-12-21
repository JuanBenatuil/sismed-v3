import type { CloudPort, FileQuery, RemoteFile, UploadedFile, UploadStatus } from '../../ports/CloudPort'

/** Nube simulada en memoria (Drive falso) para tests. */
export class MemoryCloud implements CloudPort {
  folders = new Map<string, string>() // ruta → id
  files = new Map<string, { folderId: string; name: string; content: Blob; modifiedTime: string }>()
  appFiles = new Map<string, string>()
  private appMeta = new Map<string, { id: string; modifiedTime: string }>()
  private clock = 0
  /** Hora de modificación como la daría Drive: la del reloj, siempre creciente. */
  private tick() {
    this.clock = Math.max(Date.now(), this.clock + 1)
    return new Date(this.clock).toISOString()
  }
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
    this.files.set(id, { folderId, name, content, modifiedTime: this.tick() })
    return id
  }
  async readAppFile(name: string) {
    this.check()
    return this.appFiles.get(name)
  }
  async writeAppFile(name: string, content: string) {
    this.check()
    this.appFiles.set(name, content)
    this.appMeta.set(name, { id: this.appMeta.get(name)?.id ?? `app-${++this.n}`, modifiedTime: this.tick() })
  }

  async listFiles(q: FileQuery): Promise<RemoteFile[]> {
    this.check()
    const all: RemoteFile[] = q.appData
      ? [...this.appMeta].map(([name, m]) => ({ id: m.id, name, modifiedTime: m.modifiedTime }))
      : [...this.files].map(([id, f]) => ({
          id,
          name: f.name,
          parentId: f.folderId,
          modifiedTime: f.modifiedTime,
        }))
    return all.filter(
      (f) =>
        (!q.name || f.name === q.name) &&
        (!q.namePrefix || f.name.startsWith(q.namePrefix)) &&
        (!q.parentId || f.parentId === q.parentId) &&
        (!q.since || f.modifiedTime > q.since),
    )
  }

  async readFile(id: string) {
    this.check()
    const f = this.files.get(id)
    if (f) return f.content
    const app = [...this.appMeta].find(([, m]) => m.id === id)
    if (app) return new Blob([this.appFiles.get(app[0])!], { type: 'application/json' })
    throw new Error('No existe')
  }

  /** Como en Drive: una carpeta a la papelera se lleva lo que tiene adentro. */
  async trashFile(id: string) {
    this.check()
    this.files.delete(id)
    for (const [fileId, f] of this.files) if (f.folderId === id) this.files.delete(fileId)
    for (const [path, folderId] of this.folders) if (folderId === id) this.folders.delete(path)
  }

  /** Subidas abiertas: URL → carpeta, nombre y lo recibido. Para tests. */
  uploads = new Map<string, { folderId: string; name: string; received: number; fileId?: string }>()
  shared = new Set<string>()

  async startUpload(folderId: string, name: string) {
    this.check()
    const url = `https://subida.ficticia/${++this.n}`
    this.uploads.set(url, { folderId, name, received: 0 })
    return url
  }
  async uploadStatus(url: string): Promise<UploadStatus> {
    this.check()
    const u = this.uploads.get(url)
    if (!u) return { state: 'expired' }
    if (!u.fileId) return { state: 'receiving', received: u.received }
    const f = this.files.get(u.fileId)!
    return {
      state: 'done',
      file: { id: u.fileId, name: f.name, mimeType: f.content.type, size: f.content.size },
    }
  }
  /** Como si el celular terminara de subir. */
  async uploadFile(url: string, file: Blob, onProgress?: (sent: number) => void): Promise<UploadedFile> {
    this.check()
    const u = this.uploads.get(url)
    if (!u) throw new Error('El enlace de subida venció')
    const id = `file-${++this.n}`
    this.files.set(id, { folderId: u.folderId, name: u.name, content: file, modifiedTime: this.tick() })
    u.received = file.size
    u.fileId = id
    onProgress?.(file.size)
    return { id, name: u.name, mimeType: file.type, size: file.size }
  }
  async shareLink(fileId: string) {
    this.check()
    this.shared.add(fileId)
    return `https://drive.ficticio/${fileId}`
  }

  /** Para tests: simula que otro PC usa la misma nube. */
  shareWith(other: MemoryCloud) {
    other.folders = this.folders
    other.files = this.files
    other.appFiles = this.appFiles
    other.appMeta = this.appMeta
    other.tick = () => this.tick()
  }

  /** Para tests: rutas visibles de los archivos subidos. */
  paths() {
    const byId = new Map([...this.folders].map(([path, id]) => [id, path]))
    return [...this.files.values()].map((f) => `${byId.get(f.folderId)}/${f.name}`).sort()
  }
}
