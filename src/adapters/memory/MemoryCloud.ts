import type { CloudPort, FileQuery, RemoteFile, UploadedFile, UploadStatus } from '../../ports/CloudPort'

type Visible = { folderId: string; name: string; content: Blob; modifiedTime: string }
type Hidden = { name: string; content: Blob; text: string; modifiedTime: string }

/**
 * Nube simulada en memoria (Drive falso) para tests. Copia lo incómodo de Drive: los archivos en la
 * papelera se pueden seguir escribiendo sin error, y lo que se sube a una carpeta en la papelera
 * queda en la papelera.
 */
export class MemoryCloud implements CloudPort {
  folders = new Map<string, string>() // ruta → id
  files = new Map<string, Visible>()
  trash = new Map<string, Visible>()
  trashedFolders = new Set<string>()
  hidden = new Map<string, Hidden>()
  /** Carpetas que recuerda este PC (GoogleDrive las guarda en localStorage). */
  private known = new Map<string, string>()
  private clock = 0
  /** Hora de modificación como la daría Drive: la del reloj, siempre creciente. */
  private tick() {
    this.clock = Math.max(Date.now(), this.clock + 1)
    return new Date(this.clock).toISOString()
  }
  /** Si se define, cada llamada lanza este error (simula sin red o token vencido). */
  fail?: () => Error
  private nextId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`

  /** Archivos ocultos por nombre → texto. */
  get appFiles() {
    return new Map([...this.hidden.values()].map((f) => [f.name, f.text]))
  }

  private check() {
    if (this.fail) throw this.fail()
  }
  async ensureFolder(path: string[], fresh = false) {
    this.check()
    let id = ''
    for (let i = 1; i <= path.length; i++) {
      const key = path.slice(0, i).join('/')
      id = (!fresh && this.known.get(key)) || this.folders.get(key) || this.nextId('folder')
      this.known.set(key, id)
      if (!this.trashedFolders.has(id)) this.folders.set(key, id)
    }
    return id
  }
  async putFile(folderId: string, name: string, content: Blob, existingId?: string) {
    this.check()
    const old = existingId ? (this.files.get(existingId) ?? this.trash.get(existingId)) : undefined
    const id = old ? existingId! : this.nextId('file')
    const file = { folderId: old?.folderId ?? folderId, name, content, modifiedTime: this.tick() }
    const trashed = this.trash.has(id) || this.trashedFolders.has(file.folderId)
    ;(trashed ? this.trash : this.files).set(id, file)
    return id
  }
  async readAppFile(name: string) {
    this.check()
    return this.appFiles.get(name)
  }
  async writeAppFile(name: string, content: string) {
    await this.putAppFile(name, new Blob([content], { type: 'application/json' }))
  }
  async putAppFile(name: string, content: Blob, existingId?: string) {
    this.check()
    const text = content.type === 'application/json' ? await content.text() : ''
    const id =
      existingId && this.hidden.has(existingId)
        ? existingId
        : ([...this.hidden].find(([, f]) => f.name === name)?.[0] ?? this.nextId('app'))
    const modifiedTime = this.tick()
    this.hidden.set(id, { name, content, text, modifiedTime })
    return { id, modifiedTime }
  }
  async deleteAppFile(id: string) {
    this.check()
    this.hidden.delete(id)
  }
  async fileInfo(id: string) {
    this.check()
    if ([...this.folders.values()].includes(id)) return { modifiedTime: '' }
    const f = this.files.get(id) ?? this.hidden.get(id)
    return f && { modifiedTime: f.modifiedTime }
  }

  async listFiles(q: FileQuery): Promise<RemoteFile[]> {
    this.check()
    const all: RemoteFile[] = q.appData
      ? [...this.hidden].map(([id, f]) => ({ id, name: f.name, modifiedTime: f.modifiedTime }))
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
        !q.notNamePrefixes?.some((p) => f.name.startsWith(p)) &&
        (!q.parentId || f.parentId === q.parentId) &&
        (!q.since || f.modifiedTime > q.since),
    )
  }

  async readFile(id: string) {
    this.check()
    const f = this.files.get(id) ?? this.hidden.get(id)
    if (f) return f.content
    throw new Error('No existe')
  }

  /** Como en Drive: una carpeta a la papelera se lleva lo que tiene adentro. */
  async trashFile(id: string) {
    this.check()
    const move = (fileId: string, f: Visible) => {
      this.files.delete(fileId)
      this.trash.set(fileId, f)
    }
    const f = this.files.get(id)
    if (f) move(id, f)
    for (const [path, folderId] of this.folders) {
      if (folderId !== id) continue
      this.folders.delete(path)
      this.trashedFolders.add(id)
      for (const [fileId, x] of this.files) if (x.folderId === id) move(fileId, x)
    }
  }

  /** Subidas abiertas: URL → carpeta, nombre y lo recibido. Para tests. */
  uploads = new Map<string, { folderId: string; name: string; received: number; fileId?: string }>()
  shared = new Set<string>()

  async startUpload(folderId: string, name: string) {
    this.check()
    const url = `https://subida.ficticia/${crypto.randomUUID()}`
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
    const id = this.nextId('file')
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
    other.trash = this.trash
    other.trashedFolders = this.trashedFolders
    other.hidden = this.hidden
    other.tick = () => this.tick()
  }

  /** Para tests: rutas visibles de los archivos subidos. */
  paths() {
    const byId = new Map([...this.folders].map(([path, id]) => [id, path]))
    return [...this.files.values()].map((f) => `${byId.get(f.folderId)}/${f.name}`).sort()
  }
}
