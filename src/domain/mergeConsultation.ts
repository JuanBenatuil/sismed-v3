import { undiscarded, type Consultation, type Photo } from './consultation'

/** Una consulta con los datos de sus fotos: lo que se compara entre PCs. */
export interface ConsultationState {
  consultation: Consultation
  photos: Photo[]
}

/** Texto igual para datos iguales, sin importar el orden de los campos. */
export function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )
}

/** El mismo paciente puede tener otro id en otro PC (mismo RUN registrado en los dos): no cuenta. */
export function sameConsultation(a: Consultation, b: Consultation) {
  return stable({ ...a, patientId: '' }) === stable({ ...b, patientId: '' })
}

const byId = (photos: Photo[]) => [...photos].sort((a, b) => (a.id < b.id ? -1 : 1))

export function sameState(a: ConsultationState, b: ConsultationState) {
  return sameConsultation(a.consultation, b.consultation) && stable(byId(a.photos)) === stable(byId(b.photos))
}

/** Lo que el médico escribió: solo si esto difiere vale la pena avisar de un conflicto. */
const written = (c: Consultation) => stable([c.report ?? '', c.reason ?? '', c.kind])

export interface MergeResult extends ConsultationState {
  /** Versión que perdió, cuando los dos PCs cambiaron lo escrito. */
  loser?: 'local' | 'remote'
}

/**
 * Une la consulta de este PC con la de la nube. `base` es lo último que los dos compartían:
 * si solo un lado cambió, gana ese, sin mirar relojes. Si cambiaron los dos, gana la terminada
 * y después la más nueva (ADR 0004); con la misma hora, la de `tie`. Las fotos de los dos lados se suman.
 */
export function mergeConsultation(
  local: ConsultationState,
  remote: ConsultationState,
  base?: ConsultationState,
  tie: 'local' | 'remote' = 'remote',
): MergeResult {
  const l = local.consultation
  const r = remote.consultation
  const finished = Boolean(l.finishedAt) !== Boolean(r.finishedAt)
  let winner: 'local' | 'remote'
  let both = false
  // Ya terminada e igual en los dos lados: las fotos que valen son las de la nube.
  if (sameConsultation(l, r)) winner = l.finishedAt ? 'remote' : 'local'
  else if (finished) {
    winner = l.finishedAt ? 'local' : 'remote'
    const old = winner === 'local' ? r : l
    both = !base || written(old) !== written(base.consultation)
  } else if (base && sameConsultation(l, base.consultation)) winner = 'remote'
  else if (base && sameConsultation(r, base.consultation)) winner = 'local'
  else {
    winner = l.updatedAt === r.updatedAt ? tie : l.updatedAt > r.updatedAt ? 'local' : 'remote'
    both = true
  }
  const consultation = mergeDiscard(winner === 'local' ? l : r, l, r, base?.consultation)
  const photos = consultation.finishedAt
    ? (winner === 'local' ? local : remote).photos
    : mergePhotos(local.photos, remote.photos, base?.photos ?? [], winner)
  return {
    consultation,
    photos,
    ...(both && written(l) !== written(r) ? { loser: winner === 'local' ? 'remote' : 'local' } : {}),
  }
}

/**
 * Descartar o recuperar (#127) se une aparte de lo escrito: escribir en un PC no deshace el descarte del
 * otro, ni al revés. Si los dos lo cambiaron, vale el de la versión que ganó.
 */
function mergeDiscard(winner: Consultation, l: Consultation, r: Consultation, base?: Consultation) {
  if (winner.finishedAt) return undiscarded(winner)
  const mark = ({ discardedAt, discardedPhotoIds }: Consultation) => ({
    ...(discardedAt ? { discardedAt } : {}),
    ...(discardedPhotoIds ? { discardedPhotoIds } : {}),
  })
  const changed = (c: Consultation) => base && stable(mark(c)) !== stable(mark(base))
  const from = changed(l) && !changed(r) ? l : changed(r) && !changed(l) ? r : winner
  return from === winner ? winner : { ...undiscarded(winner), ...mark(from) }
}

function mergePhotos(local: Photo[], remote: Photo[], base: Photo[], winner: 'local' | 'remote') {
  const theirs = new Map(remote.map((p) => [p.id, p]))
  const before = new Map(base.map((p) => [p.id, stable(p)]))
  const out = local.map((mine) => {
    const other = theirs.get(mine.id)
    theirs.delete(mine.id)
    if (!other) return mine
    if (stable(mine) === before.get(mine.id)) return other
    if (stable(other) === before.get(mine.id)) return mine
    return winner === 'local' ? mine : other
  })
  return [...out, ...theirs.values()]
}
