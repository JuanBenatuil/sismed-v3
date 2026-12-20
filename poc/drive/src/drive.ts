// Cliente mínimo de Drive API v3 con fetch.
import { invalidateToken, NeedsReconnect } from './auth';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export type DriveFile = { id: string; name: string; modifiedTime?: string; webViewLink?: string };

async function call(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    invalidateToken('Drive respondió 401');
    throw new NeedsReconnect();
  }
  if (!res.ok) throw new Error(`Drive ${res.status}: ${await res.text()}`);
  return res;
}

export async function whoAmI(token: string): Promise<{ emailAddress: string; displayName: string }> {
  const res = await call(token, `${API}/about?fields=user(emailAddress,displayName)`);
  return (await res.json()).user;
}

export function escapeQ(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function findFiles(token: string, q: string, space: 'drive' | 'appDataFolder' = 'drive'): Promise<DriveFile[]> {
  const params = new URLSearchParams({
    q: `${q} and trashed = false`,
    spaces: space,
    fields: 'files(id,name,modifiedTime,webViewLink)',
    pageSize: '100',
  });
  const res = await call(token, `${API}/files?${params}`);
  return (await res.json()).files as DriveFile[];
}

export async function createFolder(token: string, name: string, parentId?: string): Promise<DriveFile> {
  const res = await call(token, `${API}/files?fields=id,name,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parentId ? { parents: [parentId] } : {}) }),
  });
  return res.json();
}

/** Sube (o reemplaza si existingId) un archivo con upload multipart. */
export async function uploadFile(
  token: string,
  meta: { name: string; mimeType: string; parents?: string[] },
  content: Blob,
  existingId?: string,
): Promise<DriveFile> {
  const body = new FormData();
  const metadata = existingId ? { name: meta.name, mimeType: meta.mimeType } : meta;
  body.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  body.append('file', content);
  const url = existingId
    ? `${UPLOAD}/files/${existingId}?uploadType=multipart&fields=id,name,modifiedTime,webViewLink`
    : `${UPLOAD}/files?uploadType=multipart&fields=id,name,modifiedTime,webViewLink`;
  const res = await call(token, url, { method: existingId ? 'PATCH' : 'POST', body });
  return res.json();
}

export async function downloadText(token: string, id: string): Promise<string> {
  const res = await call(token, `${API}/files/${id}?alt=media`);
  return res.text();
}

/** Busca o crea la ruta de carpetas (solo ve las carpetas que creó la app: scope drive.file). */
export async function ensurePath(token: string, parts: string[]): Promise<DriveFile> {
  const cache: Record<string, string> = JSON.parse(localStorage.getItem('poc-drive:folders') ?? '{}');
  let parent: DriveFile | null = null;
  const done: string[] = [];
  for (const name of parts) {
    done.push(name);
    const key = done.join('/');
    if (cache[key]) {
      parent = { id: cache[key], name };
      continue;
    }
    const parentClause: string = parent ? `'${parent.id}' in parents` : `'root' in parents`;
    const found = await findFiles(token, `name = '${escapeQ(name)}' and mimeType = '${FOLDER_MIME}' and ${parentClause}`);
    parent = found[0] ?? (await createFolder(token, name, parent?.id));
    cache[key] = parent.id;
  }
  localStorage.setItem('poc-drive:folders', JSON.stringify(cache));
  return parent!;
}

export function forgetFolderCache() {
  localStorage.removeItem('poc-drive:folders');
}
