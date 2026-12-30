// Cola local-first en IndexedDB: se guarda aquí primero y se sube después.
import { createStore, del, entries, set } from 'idb-keyval';
import { ensurePath, uploadFile } from './drive';

const store = createStore('poc-drive', 'cola');

export type QueuedFile = { name: string; mimeType: string; blob: Blob };
export type QueueItem = {
  id: string;
  creado: string;
  ruta: string[];
  archivos: QueuedFile[];
  subidos: string[];
  intentos: number;
  error?: string;
};

export async function enqueue(item: Omit<QueueItem, 'id' | 'creado' | 'subidos' | 'intentos'>): Promise<QueueItem> {
  const full: QueueItem = { ...item, id: crypto.randomUUID(), creado: new Date().toISOString(), subidos: [], intentos: 0 };
  await set(full.id, full, store);
  return full;
}

export async function pending(): Promise<QueueItem[]> {
  return (await entries<string, QueueItem>(store)).map(([, v]) => v).sort((a, b) => a.creado.localeCompare(b.creado));
}

/** Sube un elemento. Reanuda donde quedó (archivos ya subidos no se repiten). Devuelve el link de la carpeta. */
export async function uploadItem(token: string, item: QueueItem): Promise<string | undefined> {
  item.intentos++;
  try {
    const folder = await ensurePath(token, item.ruta);
    for (const f of item.archivos) {
      if (item.subidos.includes(f.name)) continue;
      await uploadFile(token, { name: f.name, mimeType: f.mimeType, parents: [folder.id] }, f.blob);
      item.subidos.push(f.name);
      await set(item.id, item, store);
    }
    await del(item.id, store); // sale de la cola; en la app real los datos siguen en la base local
    return `https://drive.google.com/drive/folders/${folder.id}`;
  } catch (e) {
    item.error = String(e);
    await set(item.id, item, store);
    throw e;
  }
}
