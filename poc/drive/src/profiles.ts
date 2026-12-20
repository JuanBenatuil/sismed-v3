// perfiles.json en appDataFolder (oculto en Drive).
import { downloadText, findFiles, uploadFile } from './drive';

export type Perfil = { id: string; nombre: string; creado: string };
export type PerfilesDoc = { version: 1; actualizado: string; perfiles: Perfil[] };

const LOCAL_KEY = 'poc-drive:perfiles';
const FILE = 'perfiles.json';

export function localProfiles(): PerfilesDoc {
  return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null') ?? { version: 1, actualizado: '', perfiles: [] };
}
function saveLocal(doc: PerfilesDoc) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(doc));
}

async function remoteFile(token: string) {
  return (await findFiles(token, `name = '${FILE}'`, 'appDataFolder'))[0];
}

/** Baja perfiles.json y lo mezcla con lo local (unión por id: nunca se pierde un perfil). */
export async function pullProfiles(token: string): Promise<PerfilesDoc> {
  const f = await remoteFile(token);
  const local = localProfiles();
  if (!f) return local;
  const remote = JSON.parse(await downloadText(token, f.id)) as PerfilesDoc;
  const merged = mergeProfiles(local, remote);
  saveLocal(merged);
  return merged;
}

export function mergeProfiles(a: PerfilesDoc, b: PerfilesDoc): PerfilesDoc {
  const byId = new Map<string, Perfil>();
  [...a.perfiles, ...b.perfiles].forEach((p) => byId.set(p.id, p));
  return {
    version: 1,
    actualizado: [a.actualizado, b.actualizado].sort().at(-1) ?? '',
    perfiles: [...byId.values()].sort((x, y) => x.creado.localeCompare(y.creado)),
  };
}

export function addLocalProfile(nombre: string): PerfilesDoc {
  const doc = localProfiles();
  doc.perfiles.push({ id: crypto.randomUUID(), nombre, creado: new Date().toISOString() });
  doc.actualizado = new Date().toISOString();
  saveLocal(doc);
  return doc;
}

/** Lee-mezcla-escribe para no pisar perfiles creados en otro PC. */
export async function pushProfiles(token: string): Promise<PerfilesDoc> {
  const f = await remoteFile(token);
  let doc = localProfiles();
  if (f) doc = mergeProfiles(doc, JSON.parse(await downloadText(token, f.id)) as PerfilesDoc);
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  await uploadFile(token, { name: FILE, mimeType: 'application/json', parents: ['appDataFolder'] }, blob, f?.id);
  saveLocal(doc);
  return doc;
}
