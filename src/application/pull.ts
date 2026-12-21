import type { Consultation, Photo } from '../domain/consultation'
import type { Patient } from '../domain/patient'
import { NeedsReconnect, type CloudPort, type RemoteFile } from '../ports/CloudPort'
import type { StoragePort } from '../ports/StoragePort'
import type { SyncStatePort } from '../ports/SyncStatePort'
import { consultationFingerprint, dropPending, fingerprint, reportFileName } from './backup'

/**
 * Trae a este PC lo que otros PCs subieron a la nube (#8).
 * Regla de JuanDi (ADR 0004): si la misma consulta cambió en los dos lados, gana la versión más
 * nueva y la otra se guarda como copia en la nube, con aviso. Nunca se pierde nada.
 */
type Ctx = {
  /** Almacenamiento local directo: lo que se trae no vuelve a la bandeja de salida. */
  local: StoragePort
  sync: SyncStatePort
  cloud: CloudPort
  now?: () => Date
}

export type PullResult = {
  patients: number
  consultations: number
  /** Conflictos resueltos (se guardó una copia). */
  conflicts: number
  /** Avisos para el médico (RUN repetido, archivo dañado). */
  warnings: string[]
  /** Faltó traer algo; se reintenta. */
  incomplete?: boolean
}

const LAST_PULL = 'pull:last'
/** Margen por relojes distintos entre PCs y Drive. */
const MARGIN_MS = 2 * 60 * 1000

type ConsultaFile = { version: 1; consultation: Consultation; patient?: Patient; photos: Photo[] }

const stamp = (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')

async function readJson<T>(cloud: CloudPort, f: RemoteFile): Promise<T> {
  return JSON.parse(await (await cloud.readFile(f.id)).text()) as T
}

async function pendingAt(sync: SyncStatePort, key: string) {
  return (await sync.list()).find((i) => i.key === key)?.at
}

export async function runPull(ctx: Ctx): Promise<PullResult> {
  const r: PullResult = { patients: 0, consultations: 0, conflicts: 0, warnings: [] }
  const now = ctx.now?.() ?? new Date()
  const last = await ctx.sync.getRemoteId(LAST_PULL)
  const since = last ? new Date(Date.parse(last) - MARGIN_MS).toISOString() : undefined

  // Consultas descartadas en otro PC (#85): se sacan aquí antes de mirar las demás.
  for (const f of await ctx.cloud.listFiles({ appData: true, namePrefix: 'descartada-', since })) {
    try {
      const { id } = await readJson<{ id: string }>(ctx.cloud, f)
      if (typeof id !== 'string' || (await ctx.sync.getRemoteId(`discarded:${id}`))) continue
      if (await ctx.local.getConsultation(id)) {
        await ctx.local.deleteConsultation(id)
        await dropPending(ctx.sync, id)
        r.consultations++
      }
      await ctx.sync.setRemoteId(`discarded:${id}`, f.id)
    } catch (e) {
      if (e instanceof NeedsReconnect) throw e
      r.warnings.push('No se pudo leer una consulta descartada en la nube.')
      r.incomplete = true
    }
  }
  for (const f of await ctx.cloud.listFiles({ appData: true, namePrefix: 'paciente-', since })) {
    if (f.name.includes(' copia')) continue
    try {
      await pullPatient(ctx, f, now, r)
    } catch (e) {
      if (e instanceof NeedsReconnect) throw e
      r.warnings.push(`No se pudo leer ${f.name} de la nube.`)
    }
  }
  for (const f of await ctx.cloud.listFiles({ name: 'consulta.json', since })) {
    try {
      await pullConsultation(ctx, f, now, r)
    } catch (e) {
      if (e instanceof NeedsReconnect) throw e
      r.warnings.push('No se pudo leer una consulta de la nube.')
      r.incomplete = true
    }
  }
  // Si faltó algo (una foto que aún no sube), la próxima pasada vuelve a mirar desde el mismo punto.
  if (!r.incomplete) await ctx.sync.setRemoteId(LAST_PULL, now.toISOString())
  return r
}

async function savePatientSafe(ctx: Ctx, p: Patient, r: PullResult) {
  const sameRun = await ctx.local.findPatientByRun(p.runBody, p.profileId)
  if (sameRun && sameRun.id !== p.id) {
    r.warnings.push(
      `El paciente ${p.name} está registrado dos veces con el mismo RUN; se dejó el de este equipo.`,
    )
    return false
  }
  await ctx.local.savePatient(p)
  return true
}

async function pullPatient(ctx: Ctx, f: RemoteFile, now: Date, r: PullResult) {
  const text = await (await ctx.cloud.readFile(f.id)).text()
  const remote = JSON.parse(text) as Patient
  const key = `patient:${remote.id}`
  const hash = fingerprint(text)
  if ((await ctx.sync.getRemoteId(`synced:${key}`)) === hash) return
  const local = await ctx.local.getPatient(remote.id)
  const pending = await pendingAt(ctx.sync, key)
  if (local && pending) {
    // Cambió en los dos lados: gana la más nueva, la otra queda como copia.
    r.conflicts++
    const localWins = local.updatedAt >= remote.updatedAt
    const loser = localWins ? text : JSON.stringify(local)
    await ctx.cloud.writeAppFile(`paciente-${remote.id} copia ${stamp(now)}.json`, loser)
    if (localWins) {
      await ctx.sync.setRemoteId(`synced:${key}`, hash)
      return
    }
    await ctx.sync.done(key, pending)
  }
  if (await savePatientSafe(ctx, remote, r)) {
    await ctx.sync.setRemoteId(`synced:${key}`, hash)
    r.patients++
  }
}

async function pullConsultation(ctx: Ctx, f: RemoteFile, now: Date, r: PullResult) {
  const data = await readJson<ConsultaFile>(ctx.cloud, f)
  // Archivos con otro formato (por ejemplo, los de la prueba de concepto de Drive) se ignoran.
  if (data?.version !== 1 || typeof data.consultation?.id !== 'string' || !data.consultation.patientId) return
  const remote = data.consultation
  const photos = data.photos ?? []
  // Descartada en algún PC (#85): no vuelve.
  if (await ctx.sync.getRemoteId(`discarded:${remote.id}`)) return
  const key = `consultation:${remote.id}`
  const hash = consultationFingerprint(remote, photos)
  // Desde ahora este PC sube a los mismos archivos, sin duplicar.
  if (f.parentId) await ctx.sync.setRemoteId(`folder:${remote.id}`, f.parentId)
  await ctx.sync.setRemoteId(`file:consulta:${remote.id}`, f.id)
  if ((await ctx.sync.getRemoteId(`synced:${key}`)) === hash) return

  const local = await ctx.local.getConsultation(remote.id)
  const pending = await pendingAt(ctx.sync, key)
  if (local && pending) {
    r.conflicts++
    const localPhotos = await ctx.local.listPhotos(local.id)
    // Una consulta terminada (#82) le gana a una sin terminar: ya no se edita.
    const localWins =
      Boolean(local.finishedAt) !== Boolean(remote.finishedAt)
        ? Boolean(local.finishedAt)
        : local.updatedAt >= remote.updatedAt
    const loser = localWins
      ? data
      : { version: 1, consultation: local, patient: data.patient, photos: localPhotos }
    const who = localWins ? 'de otro equipo' : 'de este equipo'
    if (f.parentId) {
      const blob = new Blob([JSON.stringify(loser, null, 2)], { type: 'application/json' })
      await ctx.cloud.putFile(f.parentId, `consulta (copia ${who} ${stamp(now)}).json`, blob)
    }
    if (localWins && local.finishedAt) {
      // Terminada aquí: las fotos no elegidas ya se borraron; no se traen las del otro PC.
      await ctx.sync.setRemoteId(`synced:${key}`, hash)
      return
    }
    if (localWins) {
      // Las fotos nunca se borran: las del otro PC se suman a esta versión, que se sube después (#75).
      const mine = new Set(localPhotos.map((x) => x.id))
      const theirs = photos.filter((x) => !mine.has(x.id))
      if (await pullPhotos(ctx, remote.id, theirs, f.parentId))
        await ctx.sync.setRemoteId(`synced:${key}`, hash)
      else r.incomplete = true
      return
    }
    await ctx.sync.done(key, pending)
  }

  if (data.patient && !(await ctx.local.getPatient(data.patient.id))) {
    if (!(await savePatientSafe(ctx, data.patient, r))) return
  }
  await ctx.local.saveConsultation(remote)
  const complete =
    (await pullPhotos(ctx, remote.id, photos, f.parentId)) && (await pullReportFile(ctx, remote, f.parentId))
  if (complete) await ctx.sync.setRemoteId(`synced:${key}`, hash)
  else r.incomplete = true
  const listed = new Set(photos.map((x) => x.id))
  const extra = (await ctx.local.listPhotos(remote.id)).filter((x) => !listed.has(x.id))
  if (remote.finishedAt) {
    // Se terminó en el otro PC (#82): las fotos que ya no lista son las no elegidas, que se borraron.
    for (const x of extra) await ctx.local.deletePhoto(x.id)
  } else if (extra.length) {
    // Fotos de este PC que la versión de la nube no lista: se vuelve a subir la consulta con todas (#75).
    await ctx.sync.enqueue({ key, kind: 'consultation', id: remote.id, at: new Date().toISOString() })
  }
  r.consultations++
}

/** Fotos que se bajan a la vez. */
const PHOTOS_AT_ONCE = 4

/** Devuelve false si alguna foto aún no está en la nube. Las que ya están se traen igual. */
async function pullPhotos(ctx: Ctx, consultationId: string, photos: Photo[], folderId?: string) {
  let complete = true
  const have = new Map((await ctx.local.listPhotos(consultationId)).map((p) => [p.id, p]))
  const missing = photos.filter((p) => !have.has(p.id))
  const files =
    missing.length && folderId ? await ctx.cloud.listFiles({ parentId: folderId, namePrefix: 'foto' }) : []
  for (const p of photos) {
    const mine = have.get(p.id)
    if (mine && JSON.stringify(mine) !== JSON.stringify(p)) await ctx.local.updatePhoto(p)
  }
  const toFetch: { p: Photo; fileId: string }[] = []
  for (const p of missing) {
    // El nombre de la foto termina en los 6 primeros caracteres de su id (ver backup.ts).
    const file = files.find((x) => x.name.replace(/\.\w+$/, '').endsWith(` ${p.id.slice(0, 6)}`))
    if (file) toFetch.push({ p, fileId: file.id })
    else complete = false // aún no sube desde el otro PC: llegará en la próxima pasada
  }
  for (let i = 0; i < toFetch.length; i += PHOTOS_AT_ONCE) {
    const batch = toFetch.slice(i, i + PHOTOS_AT_ONCE)
    const blobs = await Promise.all(batch.map((x) => ctx.cloud.readFile(x.fileId)))
    for (let j = 0; j < batch.length; j++) {
      await ctx.local.addPhoto(batch[j].p, blobs[j])
      await ctx.sync.setRemoteId(`file:photo:${batch[j].p.id}`, batch[j].fileId)
    }
  }
  return complete
}

/** Informe importado (#62): su PDF original. Devuelve false si aún no está en la nube. */
async function pullReportFile(ctx: Ctx, c: Consultation, folderId?: string) {
  if (!c.imported || (await ctx.local.getReportFile(c.id))) return true
  if (!folderId) return false
  const [file] = await ctx.cloud.listFiles({ parentId: folderId, name: reportFileName(c) })
  if (!file) return false
  await ctx.local.saveReportFile(c.id, await ctx.cloud.readFile(file.id))
  await ctx.sync.setRemoteId(`file:pdf:${c.id}`, file.id)
  return true
}
