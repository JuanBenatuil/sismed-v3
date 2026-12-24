import {
  CloudUnavailable,
  NeedsReconnect,
  type CloudPort,
  type FileQuery,
  type RemoteFile,
} from '../../ports/CloudPort'
import { uploadInChunks, uploadStatus } from './resumable'

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER = 'application/vnd.google-apps.folder'
const FOLDERS_KEY = 'sismed.google.folders'

/** Sin respuesta en este tiempo, la petición se da por perdida (#133): si no, la subida quedaba pegada. */
export const ANSWER_MS = 60_000
/** Al mandar o traer un archivo se suma tiempo por su tamaño, para no cortar una conexión lenta (25 KB/s). */
const BYTES_PER_MS = 25
const DOWNLOAD_MS = 5 * 60_000

type Fetch = typeof fetch

/** Respaldo en Google Drive con scope `drive.file` (solo ve lo que creó la app). */
export class GoogleDrive implements CloudPort {
  private token: () => string
  private onUnauthorized: () => void
  private fetch: Fetch

  constructor(token: () => string, onUnauthorized: () => void = () => {}, f: Fetch = fetch.bind(globalThis)) {
    this.token = token
    this.onUnauthorized = onUnauthorized
    this.fetch = f
  }

  private async call(url: string, init: RequestInit = {}, ms = ANSWER_MS) {
    const headers = { ...init.headers, Authorization: `Bearer ${this.token()}` }
    const signal = AbortSignal.timeout(ms)
    let res: Response
    try {
      const answer = await this.fetch(url, { ...init, headers, signal })
      // Se lee completa aquí: la conexión también se puede cortar a mitad de la respuesta.
      const body = await answer.blob()
      res = new Response(body.size ? body : null, { status: answer.status, headers: answer.headers })
    } catch {
      throw new CloudUnavailable()
    }
    if (res.status === 401) {
      this.onUnauthorized()
      throw new NeedsReconnect()
    }
    if (!res.ok) throw await failure(res)
    return res
  }

  private async find(q: string, space: 'drive' | 'appDataFolder' = 'drive') {
    const params = new URLSearchParams({
      q: `${q} and trashed = false`,
      spaces: space,
      fields: 'files(id)',
      pageSize: '10',
    })
    const res = await this.call(`${API}/files?${params}`)
    return ((await res.json()).files as { id: string }[])[0]?.id
  }

  async ensureFolder(path: string[], fresh = false) {
    const keys = path.map((_, i) => path.slice(0, i + 1).join('/'))
    if (fresh) {
      const cache = readFolders()
      for (const key of keys) delete cache[key]
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(cache))
    }
    let parent = 'root'
    for (const [i, key] of keys.entries()) parent = await this.folder(key, path[i], parent)
    return parent
  }

  /** Carpetas que se están buscando o creando: dos subidas a la vez no crean la misma dos veces (#133). */
  private opening = new Map<string, Promise<string>>()

  private folder(key: string, name: string, parent: string) {
    const known = readFolders()[key]
    if (known) return known
    const now = this.opening.get(key)
    if (now) return now
    const work = this.findOrCreateFolder(name, parent)
      .then((id) => {
        localStorage.setItem(FOLDERS_KEY, JSON.stringify({ ...readFolders(), [key]: id }))
        return id
      })
      .finally(() => this.opening.delete(key))
    this.opening.set(key, work)
    return work
  }

  private async findOrCreateFolder(name: string, parent: string): Promise<string> {
    const found = await this.find(
      `name = '${escapeQ(name)}' and mimeType = '${FOLDER}' and '${parent}' in parents`,
    )
    if (found) return found
    const res = await this.call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
    })
    return (await res.json()).id
  }

  private async upload(meta: object, content: Blob, existingId?: string) {
    return (await this.uploadInfo(meta, content, existingId)).id
  }

  private async uploadInfo(meta: object, content: Blob, existingId?: string) {
    const body = new FormData()
    body.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }))
    body.append('file', content)
    const url = existingId
      ? `${UPLOAD}/files/${existingId}?uploadType=multipart&fields=id,modifiedTime`
      : `${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`
    const ms = ANSWER_MS + Math.ceil(content.size / BYTES_PER_MS)
    const res = await this.call(url, { method: existingId ? 'PATCH' : 'POST', body }, ms)
    return (await res.json()) as { id: string; modifiedTime: string }
  }

  async putFile(folderId: string, name: string, content: Blob, existingId?: string) {
    const meta = { name, mimeType: content.type || 'application/octet-stream' }
    if (existingId) {
      try {
        return await this.upload(meta, content, existingId)
      } catch (e) {
        // Si alguien borró el archivo en Drive, se vuelve a crear.
        if (!isGone(e)) throw e
      }
    }
    return this.upload({ ...meta, parents: [folderId] }, content)
  }

  async readAppFile(name: string) {
    const id = await this.find(`name = '${escapeQ(name)}'`, 'appDataFolder')
    if (!id) return undefined
    return (await this.call(`${API}/files/${id}?alt=media`)).text()
  }

  async writeAppFile(name: string, content: string) {
    const id = await this.find(`name = '${escapeQ(name)}'`, 'appDataFolder')
    const blob = new Blob([content], { type: 'application/json' })
    const meta = { name, mimeType: 'application/json' }
    await this.upload(id ? meta : { ...meta, parents: ['appDataFolder'] }, blob, id)
  }

  async putAppFile(name: string, content: Blob, existingId?: string) {
    const meta = { name, mimeType: content.type || 'application/octet-stream' }
    if (existingId) {
      try {
        return await this.uploadInfo(meta, content, existingId)
      } catch (e) {
        if (!isGone(e)) throw e
      }
    }
    const id = await this.find(`name = '${escapeQ(name)}'`, 'appDataFolder')
    return this.uploadInfo(id ? meta : { ...meta, parents: ['appDataFolder'] }, content, id)
  }

  async deleteAppFile(id: string) {
    try {
      await this.call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
    } catch (e) {
      if (!isGone(e)) throw e
    }
  }

  async fileInfo(id: string) {
    try {
      const res = await this.call(`${API}/files/${encodeURIComponent(id)}?fields=modifiedTime,trashed`)
      const f = (await res.json()) as { modifiedTime: string; trashed?: boolean }
      return f.trashed ? undefined : { modifiedTime: f.modifiedTime }
    } catch (e) {
      if (!isGone(e)) throw e
      return undefined
    }
  }

  async listFiles(q: FileQuery): Promise<RemoteFile[]> {
    const parts = ['trashed = false']
    if (q.name) parts.push(`name = '${escapeQ(q.name)}'`)
    if (q.namePrefix) parts.push(`name contains '${escapeQ(q.namePrefix)}'`)
    for (const p of q.notNamePrefixes ?? []) parts.push(`not name contains '${escapeQ(p)}'`)
    if (q.parentId) parts.push(`'${escapeQ(q.parentId)}' in parents`)
    if (q.since) parts.push(`modifiedTime > '${q.since}'`)
    const out: RemoteFile[] = []
    let pageToken = ''
    do {
      const params = new URLSearchParams({
        q: parts.join(' and '),
        spaces: q.appData ? 'appDataFolder' : 'drive',
        fields: 'nextPageToken,files(id,name,parents,modifiedTime)',
        pageSize: '1000',
        ...(pageToken ? { pageToken } : {}),
      })
      const data = await (await this.call(`${API}/files?${params}`)).json()
      for (const f of data.files as {
        id: string
        name: string
        parents?: string[]
        modifiedTime: string
      }[]) {
        // "contains" de Drive busca palabras: se confirma que de verdad empiece así.
        if (q.namePrefix && !f.name.startsWith(q.namePrefix)) continue
        if (q.notNamePrefixes?.some((p) => f.name.startsWith(p))) continue
        out.push({ id: f.id, name: f.name, parentId: f.parents?.[0], modifiedTime: f.modifiedTime })
      }
      pageToken = data.nextPageToken ?? ''
    } while (pageToken)
    return out
  }

  async readFile(id: string) {
    return (await this.call(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, DOWNLOAD_MS)).blob()
  }

  async trashFile(id: string) {
    try {
      await this.call(`${API}/files/${encodeURIComponent(id)}?fields=id`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      })
    } catch (e) {
      // Ya la borraron a mano en Drive: no hay nada que hacer.
      if (!isGone(e)) throw e
    }
  }

  async startUpload(folderId: string, name: string) {
    const res = await this.call(`${UPLOAD}/files?uploadType=resumable&fields=id,name,mimeType,size`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, parents: [folderId] }),
    })
    const url = res.headers.get('Location')
    if (!url) throw new Error('Drive no entregó el enlace de subida')
    return url
  }

  uploadStatus(sessionUrl: string) {
    return uploadStatus(sessionUrl, this.fetch)
  }

  uploadFile(sessionUrl: string, file: Blob, onProgress?: (sent: number) => void) {
    return uploadInChunks(sessionUrl, file, onProgress, this.fetch)
  }

  async shareLink(fileId: string) {
    const id = encodeURIComponent(fileId)
    await this.call(`${API}/files/${id}/permissions?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    })
    const res = await this.call(`${API}/files/${id}?fields=webViewLink`)
    return (await res.json()).webViewLink as string
  }

  /** Correo de la cuenta conectada. */
  async email(): Promise<string> {
    const res = await this.call(`${API}/about?fields=user(emailAddress)`)
    return (await res.json()).user.emailAddress
  }
}

function readFolders(): Record<string, string> {
  return JSON.parse(localStorage.getItem(FOLDERS_KEY) ?? '{}')
}

/** Por qué Drive dijo que no, en palabras que el médico entienda. */
async function failure(res: Response) {
  const data = await res.json().catch(() => undefined)
  const reason = data?.error?.errors?.[0]?.reason as string | undefined
  if (reason === 'storageQuotaExceeded') return new Error('El Google Drive está lleno. Libera espacio.')
  if (res.status === 429 || /ratelimitexceeded/i.test(reason ?? ''))
    return new CloudUnavailable('Drive pidió ir más lento.')
  return new Error(`Drive respondió ${res.status}`)
}

const isGone = (e: unknown) => e instanceof Error && e.message.endsWith('404')

export function escapeQ(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}
