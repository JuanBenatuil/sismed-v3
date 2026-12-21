/**
 * Nube donde se respalda (ADR 0003): Google Drive hoy, OneDrive después.
 * Todo adaptador debe pasar `src/test/cloudContract.ts`.
 */
export interface CloudPort {
  /** Busca o crea la ruta de carpetas visibles. Devuelve el id de la última. */
  ensureFolder(path: string[]): Promise<string>
  /** Sube un archivo a una carpeta; si viene `existingId`, lo reemplaza. Devuelve el id. */
  putFile(folderId: string, name: string, content: Blob, existingId?: string): Promise<string>
  /** Archivo oculto de la app (configuración). `undefined` si no existe. */
  readAppFile(name: string): Promise<string | undefined>
  writeAppFile(name: string, content: string): Promise<void>
  /** Busca archivos que creó la app (#8). `since`: solo modificados después (ISO). */
  listFiles(q: FileQuery): Promise<RemoteFile[]>
  readFile(id: string): Promise<Blob>
  /** Manda un archivo a la papelera de la nube (se puede recuperar unos días). Si ya no está, nada. */
  trashFile(id: string): Promise<void>
}

export interface FileQuery {
  /** Nombre exacto. */
  name?: string
  /** El nombre empieza así. */
  namePrefix?: string
  /** Buscar en la carpeta oculta de la app en vez de las visibles. */
  appData?: boolean
  parentId?: string
  since?: string
}

export interface RemoteFile {
  id: string
  name: string
  parentId?: string
  modifiedTime: string
}

/** La cuenta necesita un clic del médico para renovar el acceso (token vencido). */
export class NeedsReconnect extends Error {
  constructor() {
    super('Hace falta reconectar la cuenta')
    this.name = 'NeedsReconnect'
  }
}
