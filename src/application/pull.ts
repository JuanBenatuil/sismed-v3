import {
  hasUnseenPhotos,
  isDiscarded,
  TRASH_DAYS,
  undiscarded,
  type Consultation,
  type Photo,
} from '../domain/consultation'
import {
  mergeConsultation,
  sameConsultation,
  sameState,
  stable,
  type ConsultationState,
} from '../domain/mergeConsultation'
import type { Patient } from '../domain/patient'
import { CloudUnavailable, NeedsReconnect, type CloudPort, type RemoteFile } from '../ports/CloudPort'
import type { StoragePort } from '../ports/StoragePort'
import type { SyncStatePort } from '../ports/SyncStatePort'
import {
  cleanDiscarded,
  cleanTemporary,
  dropPending,
  fingerprint,
  listTemporary,
  reportFileName,
} from './backup'
import {
  DISCARDED,
  DONE,
  doneFile,
  idIn,
  isSettled,
  OPEN,
  openFile,
  PATIENT,
  PHOTO,
  photoIdsIn,
  readBase,
  remember,
  writeBase,
  type ConsultationRecord,
} from './cloudRecords'
import { inOrder, stampAfter } from './consultations'

/**
 * Deja este PC igual a la nube (ADR 0016). No pregunta "qué cambió desde la última vez" con el reloj
 * del PC: compara la lista completa de consultas abiertas, así lo que se saltó una pasada se corrige
 * en la siguiente. Que algo falte en la nube nunca borra nada aquí: solo una ficha terminada, o la marca
 * de una consulta que también aquí estaba en la papelera (ADR 0020).
 */
type Ctx = {
  /** Almacenamiento local directo: lo que se trae no vuelve a la bandeja de salida. */
  local: StoragePort
  sync: SyncStatePort
  cloud: CloudPort
  now?: () => Date
  /**
   * Pasada completa: revisa también todas las terminadas, los pacientes y los archivos de versiones
   * antiguas. Las rápidas miran las abiertas completas y, de lo demás, solo lo reciente.
   */
  full?: boolean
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

/** Hora de Drive (no del PC) del último cambio visto en la carpeta oculta. */
const CURSOR = 'cursor:hidden'
const MARGIN_MS = 5 * 60 * 1000
/** Archivos que se bajan a la vez. */
const AT_ONCE = 4

const stamp = (d: Date) => d.toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')

async function readJson<T>(cloud: CloudPort, f: { id: string }): Promise<T> {
  return JSON.parse(await (await cloud.readFile(f.id)).text()) as T
}

async function pendingAt(sync: SyncStatePort, key: string) {
  return (await sync.list()).find((i) => i.key === key)?.at
}

async function isSeen(sync: SyncStatePort, f: RemoteFile) {
  return (await sync.getRemoteId(`seen:${f.id}`)) === f.modifiedTime
}

/** Lo que hay en la carpeta oculta, ordenado por tipo. */
async function readIndex(ctx: Ctx) {
  const cursor = await ctx.sync.getRemoteId(CURSOR)
  const full = ctx.full !== false || !cursor
  let files: RemoteFile[]
  if (full) files = await ctx.cloud.listFiles({ appData: true })
  else {
    const since = new Date(Date.parse(cursor) - MARGIN_MS).toISOString()
    const recent = await ctx.cloud.listFiles({ appData: true, since })
    const all = [...(await listTemporary(ctx.cloud)), ...recent]
    files = [...new Map(all.map((f) => [f.id, f])).values()]
  }
  const pick = (prefix: string) => files.filter((f) => f.name.startsWith(prefix))
  const byConsultation = (prefix: string) => {
    const map = new Map<string, RemoteFile[]>()
    for (const f of pick(prefix)) {
      const id = idIn(f.name, prefix)
      map.set(id, [...(map.get(id) ?? []), f])
    }
    return map
  }
  return {
    full,
    open: byConsultation(OPEN),
    done: byConsultation(DONE),
    discarded: new Set(pick(DISCARDED).map((f) => idIn(f.name, DISCARDED))),
    photos: new Map(pick(PHOTO).map((f) => [photoIdsIn(f.name).photoId, f.id])),
    patients: pick(PATIENT).filter((f) => !f.name.includes(' copia')),
    newest: files.reduce((max, f) => (f.modifiedTime > max ? f.modifiedTime : max), cursor ?? ''),
  }
}
type Index = Awaited<ReturnType<typeof readIndex>>

export async function runPull(ctx: Ctx): Promise<PullResult> {
  const r: PullResult = { patients: 0, consultations: 0, conflicts: 0, warnings: [] }
  const index = await readIndex(ctx)
  const guard = async (warning: string, work: () => Promise<unknown>) => {
    try {
      await work()
    } catch (e) {
      if (e instanceof NeedsReconnect || e instanceof CloudUnavailable) throw e
      r.warnings.push(warning)
      r.incomplete = true
    }
  }
  const unreadable = 'No se pudo leer una consulta de la nube.'

  // Terminadas primero: le ganan a la abierta y al descarte.
  const done = new Set(index.done.keys())
  await inBatches([...index.done.values()].flat(), (f) =>
    guard(unreadable, async () => {
      if (!(await isSeen(ctx.sync, f))) await pullSettled(ctx, f, r)
    }),
  )

  // Descartadas aquí que aún no suben su marca: no se vuelven a traer.
  const discarding = new Set((await ctx.sync.list()).filter((i) => i.kind === 'discard').map((i) => i.id))
  for (const [id, files] of index.open) {
    if (done.has(id) || discarding.has(id)) continue
    if (index.discarded.has(id)) {
      // Un PC la volvió a subir después del descarte: la marca manda.
      await guard(unreadable, () => cleanDiscarded(ctx.cloud, id))
      continue
    }
    for (const f of files) await guard(unreadable, () => pullOpen(ctx, f, index, r))
    // Dos PCs crearon el mismo archivo a la vez: ya unidos y subidos, sobra uno.
    if (files.length > 1) await guard(unreadable, () => dropDuplicate(ctx, id, files))
  }

  if (index.full) await guard(unreadable, () => pullLegacy(ctx, index, done, r, guard))

  for (const c of await ctx.local.listOpenConsultations())
    await guard(unreadable, () => checkLocalOpen(ctx, c, index, done, r))

  await inBatches(index.patients, (f) =>
    guard(`No se pudo leer ${f.name} de la nube.`, async () => {
      if (!(await isSeen(ctx.sync, f))) await pullPatient(ctx, f, ctx.now?.() ?? new Date(), r)
    }),
  )

  if (index.full)
    for (const id of index.open.keys())
      if (done.has(id))
        await guard(unreadable, async () => {
          await cleanTemporary(ctx.cloud, await readJson(ctx.cloud, index.done.get(id)![0]))
        })

  if (!r.incomplete && index.newest) await ctx.sync.setRemoteId(CURSOR, index.newest)
  return r
}

async function inBatches<T>(items: T[], work: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += AT_ONCE) await Promise.all(items.slice(i, i + AT_ONCE).map(work))
}

/** Una consulta sin terminar en este PC: ¿sigue así en la nube? */
async function checkLocalOpen(ctx: Ctx, c: Consultation, index: Index, done: Set<string>, r: PullResult) {
  if (done.has(c.id)) return // su ficha terminada no se pudo leer en esta pasada
  const inCloud = index.open.has(c.id)
  if (!inCloud || index.discarded.has(c.id)) {
    // Dejó de estar abierta: puede haberse terminado en otro PC hace tiempo.
    const [f] = await ctx.cloud.listFiles({ appData: true, name: doneFile(c.id) })
    if (f) return pullSettled(ctx, f, r)
  }
  if (index.discarded.has(c.id)) {
    await inOrder(c.id, async () => {
      const mine = await ctx.local.getConsultation(c.id)
      if (mine && !isDiscarded(mine)) await rescue(ctx, mine, r)
      await ctx.local.deleteConsultation(c.id)
    })
    await dropPending(ctx.sync, c.id)
    r.consultations++
    return
  }
  // Lo que está aquí y no en la nube se sube, aunque la bandeja de salida lo haya perdido.
  const queued = new Set((await ctx.sync.list()).map((i) => i.key))
  const at = new Date().toISOString()
  const photos = await ctx.local.listPhotos(c.id)
  const base = await readBase(ctx.sync, c.id)
  const key = `consultation:${c.id}`
  if (!queued.has(key) && (!inCloud || !base || !contains(base, { consultation: c, photos })))
    await ctx.sync.enqueue({ key, kind: 'consultation', id: c.id, at })
  for (const p of photos)
    if (!index.photos.has(p.id) && !queued.has(`photo:${p.id}`))
      await ctx.sync.enqueue({ key: `photo:${p.id}`, kind: 'photo', id: p.id, consultationId: c.id, at })
  if (index.full) await emptyTrash(ctx, c, index, r)
}

const DAY_MS = 24 * 3600_000

/**
 * Cumplió su plazo en la papelera (#127): se borra para siempre, aquí y en los otros PCs. El plazo se mide
 * con la hora de Drive, no solo con la del PC: un reloj mal puesto no puede vaciar la papelera. Y solo si
 * la nube tiene lo mismo que este PC.
 */
async function emptyTrash(ctx: Ctx, c: Consultation, index: Index, r: PullResult) {
  if (!isDiscarded(c)) return
  const old = (from: string, to: number) => to - Date.parse(from) > TRASH_DAYS * DAY_MS
  const files = index.open.get(c.id) ?? []
  const now = (ctx.now?.() ?? new Date()).getTime()
  if (!files.length || !old(c.discardedAt!, now)) return
  if (!files.every((f) => old(f.modifiedTime, Date.parse(index.newest)))) return
  await inOrder(c.id, async () => {
    // Se relee: pudo recuperarse recién.
    const consultation = await ctx.local.getConsultation(c.id)
    const photos = await ctx.local.listPhotos(c.id)
    const base = await readBase(ctx.sync, c.id)
    if (!consultation || !isDiscarded(consultation) || !base) return
    if (!contains(base, { consultation, photos }) || base.photos.length !== photos.length) return
    await ctx.local.deleteConsultation(c.id)
    await dropPending(ctx.sync, c.id)
    await ctx.sync.enqueue({
      key: `discard:${c.id}`,
      kind: 'discard',
      id: c.id,
      at: new Date().toISOString(),
    })
    r.consultations++
  })
}

/**
 * Otro PC la borró para siempre, pero aquí no estaba en la papelera: se recuperó sin internet, o la descartó
 * una versión anterior de la app. Sus fotos no se borran: pasan a una consulta nueva, porque la marca de la
 * original es permanente. El id sale del original, así dos PCs no crean dos copias.
 */
async function rescue(ctx: Ctx, c: Consultation, r: PullResult) {
  const photos = await ctx.local.listPhotos(c.id)
  if (!photos.length) return
  const id = `${c.id}-r`
  const at = new Date().toISOString()
  await ctx.local.saveConsultation({ ...c, id, updatedAt: stampAfter(c) })
  await ctx.sync.enqueue({ key: `consultation:${id}`, kind: 'consultation', id, at })
  for (const p of photos) {
    const image = await ctx.local.getPhotoImage(p.id)
    if (!image) continue
    const copy = { ...p, id: `${p.id}-r`, consultationId: id }
    await ctx.local.addPhoto(copy, image)
    await ctx.sync.enqueue({
      key: `photo:${copy.id}`,
      kind: 'photo',
      id: copy.id,
      consultationId: id,
      at,
    })
  }
  r.warnings.push(await backNotice(ctx, c, photos.length))
}

/** Aviso de una consulta descartada que vuelve por sus fotos. */
async function backNotice(ctx: Ctx, c: Consultation, photos: number) {
  const name = (await ctx.local.getPatient(c.patientId))?.name ?? 'un paciente'
  const n = photos === 1 ? 'una foto' : `${photos} fotos`
  return `La consulta de ${name} se había descartado en otro computador, pero tiene ${n} que ahí no se vieron. Volvió a "Sin terminar".`
}

/** La nube ya tiene todo lo de aquí (puede tener además fotos que todavía no bajan). */
function contains(cloud: ConsultationState, here: ConsultationState) {
  const theirs = new Map(cloud.photos.map((p) => [p.id, stable(p)]))
  return (
    sameConsultation(cloud.consultation, here.consultation) &&
    here.photos.every((p) => theirs.get(p.id) === stable(p))
  )
}

async function dropDuplicate(ctx: Ctx, id: string, files: RemoteFile[]) {
  if (await pendingAt(ctx.sync, `consultation:${id}`)) return
  const [keep, ...extra] = [...files].sort((a, b) => (a.id < b.id ? -1 : 1))
  if ((await ctx.sync.getRemoteId(`rec:${openFile(id)}`)) !== keep.id) {
    // Se sigue usando el mismo archivo en todos los PCs; lo unido se sube ahí primero.
    await ctx.sync.setRemoteId(`rec:${openFile(id)}`, keep.id)
    const at = new Date().toISOString()
    await ctx.sync.enqueue({ key: `consultation:${id}`, kind: 'consultation', id, at })
    return
  }
  for (const f of extra) if (await isSeen(ctx.sync, f)) await ctx.cloud.deleteAppFile(f.id)
}

type ReadPhoto = (p: Photo) => string | undefined

async function pullOpen(ctx: Ctx, f: RemoteFile, index: Index, r: PullResult) {
  if (await isSeen(ctx.sync, f)) return
  const data = await readJson<ConsultationRecord>(ctx.cloud, f)
  if (!(await ctx.sync.getRemoteId(`rec:${f.name}`))) await ctx.sync.setRemoteId(`rec:${f.name}`, f.id)
  const got = await applyRemote(ctx, data, (p) => index.photos.get(p.id), r)
  if (!got) return
  await writeBase(ctx.sync, data.consultation.id, got.remote)
  await remember(ctx.sync, f.id, f.modifiedTime, got.complete)
}

async function pullSettled(ctx: Ctx, f: RemoteFile, r: PullResult) {
  const data = await readJson<ConsultationRecord>(ctx.cloud, f)
  const id = data.consultation.id
  const { visible } = data
  await ctx.sync.setRemoteId(`rec:${f.name}`, f.id)
  if (visible) {
    // Desde ahora este PC usa los mismos archivos, sin duplicar.
    await ctx.sync.setRemoteId(`folder:${id}`, visible.folderId)
    if (visible.pdfId) await ctx.sync.setRemoteId(`file:pdf:${id}`, visible.pdfId)
    for (const [photoId, fileId] of Object.entries(visible.photoIds))
      await ctx.sync.setRemoteId(`file:photo:${photoId}`, fileId)
  }
  const got = await applyRemote(ctx, data, (p) => visible?.photoIds[p.id], r)
  if (!got) return
  const pdf = await pullReportFile(ctx, data.consultation, visible?.folderId)
  await writeBase(ctx.sync, id, got.remote)
  await remember(ctx.sync, f.id, f.modifiedTime, got.complete && pdf)
  if (!pdf) r.incomplete = true
  // El que terminó la consulta no tenía la imagen de una foto elegida y este PC sí: la sube.
  const lacking = visible ? data.photos.filter((p) => !visible.photoIds[p.id]) : []
  for (const p of lacking) {
    if (!(await ctx.local.getPhotoImage(p.id))) continue
    const key = `consultation:${id}`
    if (!(await pendingAt(ctx.sync, key)))
      await ctx.sync.enqueue({ key, kind: 'consultation', id, at: new Date().toISOString() })
    break
  }
}

/**
 * Une una versión de la nube con la de este PC y guarda el resultado. Devuelve la versión de la nube
 * (con el id de paciente de este PC) y si se trajo completa; `undefined` si no se pudo aplicar.
 */
async function applyRemote(
  ctx: Ctx,
  data: ConsultationRecord,
  photoFile: ReadPhoto,
  r: PullResult,
  legacy = false,
) {
  const patientId = await localPatient(ctx, data, r)
  if (!patientId) return undefined
  const id = data.consultation.id
  const remote: ConsultationState = {
    consultation: { ...data.consultation, patientId },
    photos: data.photos ?? [],
  }
  const key = `consultation:${id}`

  // En fila con las escrituras de la pantalla: no se pisa lo que el médico está guardando.
  const step = await inOrder(id, async () => {
    const pending = await pendingAt(ctx.sync, key)
    const consultation = await ctx.local.getConsultation(id)
    if (!consultation) {
      const merged = await keepUnseen(ctx, remote, r)
      await ctx.local.saveConsultation(merged.consultation)
      return { merged, changed: true, pending }
    }
    const local = { consultation, photos: await ctx.local.listPhotos(id) }
    // Un archivo antiguo no comparte base con lo que ya está en la carpeta oculta.
    const known = await readBase(ctx.sync, id)
    const untouched = !known && (await sameAsOldSync(ctx.sync, local))
    const base = untouched ? local : legacy ? undefined : known
    const { loser, ...joined } = mergeConsultation(local, remote, base, legacy ? 'local' : 'remote')
    const merged = await keepUnseen(ctx, joined, r)
    const changed = !sameConsultation(merged.consultation, consultation)
    if (changed)
      await ctx.local.saveConsultation({ ...merged.consultation, patientId: consultation.patientId })
    // Sin base ni cambios por subir, lo de aquí es solo una versión antigua: no es conflicto.
    const lost = loser && (base || pending) ? (loser === 'local' ? local : remote) : undefined
    return { merged, changed, pending, lost, loser }
  })
  const { merged } = step
  let changed = step.changed
  if (step.lost) {
    r.conflicts++
    await saveCopy(ctx, id, data, step.lost, step.loser === 'local' ? 'de este equipo' : 'de otro equipo')
  }

  // Fotos: se suman las que faltan y se actualizan sus datos.
  let complete = true
  const have = new Map((await ctx.local.listPhotos(id)).map((p) => [p.id, p]))
  const missing: { p: Photo; fileId: string }[] = []
  for (const p of merged.photos) {
    const mine = have.get(p.id)
    if (mine) {
      if (stable(mine) === stable(p)) continue
      await ctx.local.updatePhoto(p)
      changed = true
      continue
    }
    const fileId = photoFile(p)
    if (fileId) missing.push({ p, fileId })
    else complete = false // aún no sube desde el otro PC: llegará en una próxima pasada
  }
  await inBatches(missing, async ({ p, fileId }) => {
    await ctx.local.addPhoto(p, await ctx.cloud.readFile(fileId))
    changed = true
  })
  if (merged.consultation.finishedAt) await settlePhotos(ctx, merged)

  if (sameState(merged, remote)) {
    // La nube ya tiene lo mismo: no hace falta subirlo.
    if (step.pending) await ctx.sync.done(key, step.pending)
  } else if (!step.pending) {
    await ctx.sync.enqueue({ key, kind: 'consultation', id, at: new Date().toISOString() })
  }
  if (changed) r.consultations++
  if (!complete) r.incomplete = true
  return { remote, complete }
}

/**
 * La descartaron sin ver todas sus fotos (seguían en otro PC, sin subir): sale de la papelera, para que
 * nadie pierda fotos que no sabía que existían (#127).
 */
async function keepUnseen(ctx: Ctx, s: ConsultationState, r: PullResult): Promise<ConsultationState> {
  const { consultation: c, photos } = s
  if (!hasUnseenPhotos(c, photos)) return s
  const seen = new Set(c.discardedPhotoIds)
  r.warnings.push(await backNotice(ctx, c, photos.filter((p) => !seen.has(p.id)).length))
  return { photos, consultation: { ...undiscarded(c), updatedAt: stampAfter(c) } }
}

/** Con la versión anterior de la app, lo de este PC no cambió desde su última sincronización. */
async function sameAsOldSync(sync: SyncStatePort, { consultation: c, photos }: ConsultationState) {
  const sorted = [...photos].sort((a, b) => a.id.localeCompare(b.id))
  return (
    (await sync.getRemoteId(`synced:consultation:${c.id}`)) === fingerprint(JSON.stringify({ c, sorted }))
  )
}

/**
 * Se terminó en otro PC: aquí se borran las fotos que el médico no eligió. Una foto que el otro PC
 * nunca vio no se borra: queda guardada en este equipo, fuera del informe.
 */
async function settlePhotos(ctx: Ctx, finished: ConsultationState) {
  const { consultation: c } = finished
  const inReport = new Set(finished.photos.map((p) => p.id))
  const dropped = new Set(c.droppedPhotoIds ?? [])
  for (const p of await ctx.local.listPhotos(c.id)) {
    if (inReport.has(p.id)) continue
    // Terminadas con una versión anterior no traen la lista: si la foto había subido, el otro PC la vio.
    const seen = !c.droppedPhotoIds && (await ctx.sync.getRemoteId(`file:photo:${p.id}`))
    if (dropped.has(p.id) || seen) await ctx.local.deletePhoto(p.id)
    else if (p.selected) await ctx.local.updatePhoto({ ...p, selected: false })
  }
}

/** La versión que perdió se guarda en la carpeta visible del paciente, con aviso (ADR 0004). */
async function saveCopy(
  ctx: Ctx,
  id: string,
  data: ConsultationRecord,
  lost: ConsultationState,
  who: string,
) {
  const name = `consulta (copia ${who} ${stamp(ctx.now?.() ?? new Date())}).json`
  const blob = new Blob([JSON.stringify({ version: 2, ...lost, patient: data.patient }, null, 2)], {
    type: 'application/json',
  })
  const known = await ctx.sync.getRemoteId(`folder:${id}`)
  const folderId =
    known && (await ctx.cloud.fileInfo(known))
      ? known
      : await ctx.cloud.ensureFolder(['SisMed', 'Copias de consultas'], true)
  await ctx.cloud.putFile(folderId, name, blob)
}

/**
 * Id en este PC del paciente de la consulta. Si el mismo RUN se registró por separado en los dos PCs,
 * la consulta queda en el paciente de aquí (#95).
 */
async function localPatient(ctx: Ctx, data: ConsultationRecord, r: PullResult) {
  const mine = await ctx.local.getConsultation(data.consultation.id)
  if (mine && (await ctx.local.getPatient(mine.patientId))) return mine.patientId
  if (await ctx.local.getPatient(data.consultation.patientId)) return data.consultation.patientId
  const p = data.patient
  if (!p) {
    r.incomplete = true // su paciente llega aparte; se vuelve a intentar
    return undefined
  }
  const sameRun = await ctx.local.findPatientByRun(p.runBody, p.profileId)
  if (sameRun) return sameRun.id
  await ctx.local.savePatient(p)
  r.patients++
  return p.id
}

async function pullPatient(ctx: Ctx, f: RemoteFile, now: Date, r: PullResult) {
  const text = await (await ctx.cloud.readFile(f.id)).text()
  const remote = JSON.parse(text) as Patient
  const key = `patient:${remote.id}`
  const hash = fingerprint(text)
  const finish = async () => {
    await ctx.sync.setRemoteId(`synced:${key}`, hash)
    await remember(ctx.sync, f.id, f.modifiedTime)
  }
  const local = await ctx.local.getPatient(remote.id)
  if ((await ctx.sync.getRemoteId(`synced:${key}`)) === hash || (local && stable(local) === stable(remote)))
    return finish()
  const pending = await pendingAt(ctx.sync, key)
  if (local && pending) {
    // Cambió en los dos lados: gana la más nueva, la otra queda como copia.
    r.conflicts++
    const localWins = local.updatedAt >= remote.updatedAt
    const loser = localWins ? text : JSON.stringify(local)
    await ctx.cloud.writeAppFile(`${PATIENT}${remote.id} copia ${stamp(now)}.json`, loser)
    if (localWins) return finish()
    await ctx.sync.done(key, pending)
  }
  const sameRun = await ctx.local.findPatientByRun(remote.runBody, remote.profileId)
  if (sameRun && sameRun.id !== remote.id) {
    r.warnings.push(
      `El paciente ${remote.name} está registrado dos veces con el mismo RUN; se dejó el de este equipo.`,
    )
    return finish()
  }
  await ctx.local.savePatient(remote)
  r.patients++
  await finish()
}

/** Informe importado (#62): su PDF original. Devuelve false si aún no está en la nube. */
async function pullReportFile(ctx: Ctx, c: Consultation, folderId?: string) {
  if (!c.imported || (await ctx.local.getReportFile(c.id))) return true
  if (!folderId) return false
  const known = await ctx.sync.getRemoteId(`file:pdf:${c.id}`)
  const fileId =
    known || (await ctx.cloud.listFiles({ parentId: folderId, name: reportFileName(c) })).at(0)?.id
  if (!fileId) return false
  await ctx.local.saveReportFile(c.id, await ctx.cloud.readFile(fileId))
  await ctx.sync.setRemoteId(`file:pdf:${c.id}`, fileId)
  return true
}

type Legacy = {
  id: string
  fileId: string
  folderId?: string
  open: boolean
  photos: { id: string; fileId?: string }[]
}

/**
 * Consultas de versiones anteriores: `consulta.json` y fotos en la carpeta visible. Las terminadas
 * quedan ahí tal cual. Las abiertas se traen, se suben a la carpeta oculta y, solo cuando la nube ya
 * tiene ahí la ficha y todas sus fotos, lo visible va a la papelera (30 días en Drive).
 */
async function pullLegacy(
  ctx: Ctx,
  index: Index,
  done: Set<string>,
  r: PullResult,
  guard: (warning: string, work: () => Promise<unknown>) => Promise<void>,
) {
  await inBatches(await ctx.cloud.listFiles({ name: 'consulta.json' }), (f) =>
    guard('No se pudo leer una consulta de la nube.', async () => {
      const noted = await ctx.sync.getRemoteId(`legacy:${f.id}`)
      const old = noted && (await isSeen(ctx.sync, f)) ? (JSON.parse(noted) as Legacy) : undefined
      if (old) return moveLegacy(ctx, old, index, done)
      if (await isSeen(ctx.sync, f)) return
      const data = await readJson<ConsultationRecord>(ctx.cloud, f)
      // Archivos con otro formato (por ejemplo, los de la prueba de concepto de Drive) se ignoran.
      const valid =
        data?.version === 1 && typeof data.consultation?.id === 'string' && data.consultation.patientId
      if (!valid) return remember(ctx.sync, f.id, f.modifiedTime)
      const id = data.consultation.id
      if (index.discarded.has(id) || done.has(id)) return remember(ctx.sync, f.id, f.modifiedTime)
      if (await pendingAt(ctx.sync, `discard:${id}`)) return

      if (f.parentId) await ctx.sync.setRemoteId(`folder:${id}`, f.parentId)
      await ctx.sync.setRemoteId(`file:consulta:${id}`, f.id)
      const files = f.parentId ? await ctx.cloud.listFiles({ parentId: f.parentId, namePrefix: 'foto' }) : []
      // El nombre de la foto termina en los 6 primeros caracteres de su id.
      const find: ReadPhoto = (p) =>
        files.find((x) => x.name.replace(/\.\w+$/, '').endsWith(` ${p.id.slice(0, 6)}`))?.id
      const photos = data.photos ?? []
      for (const p of photos) {
        const fileId = find(p)
        if (fileId) await ctx.sync.setRemoteId(`file:photo:${p.id}`, fileId)
      }
      const got = await applyRemote(ctx, data, find, r, true)
      if (!got) return
      const complete = got.complete && (await pullReportFile(ctx, data.consultation, f.parentId))
      const note: Legacy = {
        id,
        fileId: f.id,
        folderId: f.parentId,
        open: !isSettled(data.consultation),
        photos: photos.map((p) => ({ id: p.id, fileId: find(p) })),
      }
      await ctx.sync.setRemoteId(`legacy:${f.id}`, JSON.stringify(note))
      await remember(ctx.sync, f.id, f.modifiedTime, complete)
      if (!complete) r.incomplete = true
    }),
  )
}

async function moveLegacy(ctx: Ctx, old: Legacy, index: Index, done: Set<string>) {
  const { id } = old
  if (!old.open || done.has(id)) return
  const moved = index.open.has(id) && old.photos.every((p) => index.photos.has(p.id))
  if (!moved) return
  for (const p of old.photos) if (p.fileId) await ctx.cloud.trashFile(p.fileId)
  await ctx.cloud.trashFile(old.fileId)
  if (old.folderId && !(await ctx.cloud.listFiles({ parentId: old.folderId })).length)
    await ctx.cloud.trashFile(old.folderId)
}
