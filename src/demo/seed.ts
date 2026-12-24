import { localDate } from '../application/consultations'
import type { Consultation } from '../domain/consultation'
import { INSURANCES } from '../domain/patient'
import { newProfile } from '../domain/profile'
import type { StoragePort } from '../ports/StoragePort'
import { fakeRuns } from '../test/fakeRun'

/** Datos inventados del modo de prueba. Nunca poner pacientes reales aquí (AGENTS.md §5). */
const NAMES = [
  'Marcela Fuentes Araya',
  'Joaquín Pizarro Lillo',
  'Rosa Elena Contreras Soto',
  'Tomás Aguilera Vidal',
  'Antonia Riquelme Paz',
  'Héctor Muñoz Cárcamo',
  'Camila Undurraga Ríos',
  'Luis Alberto Sepúlveda Toro',
  'Florencia Maturana Díaz',
  'Ignacio Bravo Henríquez',
  'Patricia Oyarzún Mella',
  'Benjamín Cortés Salas',
  'Gloria Tapia Navarrete',
  'María de los Ángeles Fernández-Valdivieso Errázuriz Santa Cruz',
]
const REPORT = `## Descripción
Fosas nasales permeables, mucosa rosada, sin secreciones. Cornetes inferiores de tamaño normal. Rinofaringe libre.

Laringe: cuerdas vocales móviles y simétricas, con engrosamiento leve del tercio medio.

## Conclusión
1. Nódulos vocales incipientes.
2. Reflujo faringolaríngeo leve.

## Sugerencias
1. Fonoaudiología, 10 sesiones.
2. Control en 3 meses.`

const contact = {
  address: 'Av. Ejemplo 123, of. 45, Santiago',
  phone: '+56 2 2345 6789',
  email: 'consulta@ejemplo.cl',
}
const doctor = (id: string, name: string) => ({
  ...newProfile(name, { name, specialty: 'Otorrinolaringología', ...contact, contact: '' }),
  id,
})
export const DEMO_PROFILES = [doctor('p1', 'Dra. Ana Pérez'), doctor('p2', 'Dr. Pablo Soto')]

/** Foto de mentira que recuerda a un endoscopio: círculo rosado sobre negro. */
function fakePhoto(n: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 480
  const g = canvas.getContext('2d')!
  const x = 290 + n * 9
  g.fillStyle = '#050505'
  g.fillRect(0, 0, 640, 480)
  g.beginPath()
  g.arc(320, 240, 225, 0, 7)
  g.clip()
  const fill = g.createRadialGradient(x, 240, 20, 320, 240, 240)
  fill.addColorStop(0, '#3a0d0d')
  fill.addColorStop(0.25, '#a8453f')
  fill.addColorStop(0.7, '#d98a7c')
  fill.addColorStop(1, '#7c2f2a')
  g.fillStyle = fill
  g.fillRect(0, 0, 640, 480)
  g.strokeStyle = 'rgba(255,225,210,.5)'
  for (let i = 0; i < 6; i++) {
    g.lineWidth = 6 + i
    g.beginPath()
    g.ellipse(x, 240, 60 + i * 28 + n * 3, 40 + i * 26, n * 0.5, 0, 5)
    g.stroke()
  }
  return new Promise((done) => canvas.toBlob((b) => done(b!), 'image/jpeg', 0.85))
}

export async function seed(store: StoragePort, now = new Date()) {
  const at = (daysAgo: number, h: number, m: number) => {
    const d = new Date(now)
    d.setDate(d.getDate() - daysAgo)
    d.setHours(h, m, 0, 0)
    return d
  }
  /** Hoy, hace tantos minutos; de madrugada no se pasa al día anterior. */
  const ago = (minutes: number) =>
    new Date(Math.max(now.getTime() - minutes * 60_000, at(0, 0, 0).getTime() + (300 - minutes) * 1000))
  const runs = fakeRuns(NAMES.length)
  for (const [i, name] of NAMES.entries()) {
    await store.savePatient({
      id: `pa${i}`,
      profileId: 'p1',
      runBody: Number(runs[i].split('-')[0].replaceAll('.', '')),
      name,
      birthDate: `${1948 + i * 5}-0${1 + (i % 9)}-1${i % 9}`,
      insurance: INSURANCES[i % 6],
      email: `paciente${i + 1}@ejemplo.cl`,
      phone: `+56 9 1234 56${10 + i}`,
      createdAt: at(i, 9, 0).toISOString(),
      updatedAt: at(i, 9, 10).toISOString(),
    })
  }

  const images = await Promise.all(Array.from({ length: 8 }, (_, n) => fakePhoto(n)))
  const add = async (
    id: string,
    patient: number,
    start: Date,
    photos: { total: number; selected: number },
    more: Partial<Consultation> = {},
  ) => {
    const iso = start.toISOString()
    await store.saveConsultation({
      id,
      patientId: `pa${patient}`,
      profileId: 'p1',
      date: localDate(start),
      kind: 'Nasofibroscopía',
      status: 'borrador',
      createdAt: iso,
      updatedAt: iso,
      ...more,
    })
    for (let i = 0; i < photos.total; i++) {
      const photo = {
        id: `${id}-f${i}`,
        consultationId: id,
        takenAt: new Date(start.getTime() + i * 5000).toISOString(),
        selected: i < photos.selected,
        order: i,
        ...(i === 0 && photos.selected ? { label: 'Fosa nasal derecha' } : {}),
      }
      await store.addPhoto(photo, images[i % images.length])
    }
  }
  const sent = (start: Date, minutes: number): Partial<Consultation> => {
    const end = new Date(start.getTime() + minutes * 60_000).toISOString()
    return {
      report: REPORT,
      status: 'enviada',
      sentTo: 'paciente@ejemplo.cl',
      sentAt: end,
      finishedAt: end,
      mailThreads: [`nada-${Date.parse(end)}`],
    }
  }

  await add(
    'c0',
    0,
    ago(25),
    { total: 8, selected: 4 },
    { reason: 'Disfonía de 1 año', report: REPORT, lastStep: 3 },
  )
  await add(
    'c1',
    1,
    ago(50),
    { total: 4, selected: 2 },
    {
      ...sent(ago(50), 8),
      finishedAt: undefined,
      reason: 'Obstrucción nasal',
      lastStep: 4,
    },
  )
  await add('c2', 2, at(1, 18, 20), { total: 6, selected: 0 }, { lastStep: 2 })
  await add('c3', 7, at(2, 17, 5), { total: 0, selected: 0 })
  // Empezaron en un orden y terminaron en otro.
  const today = [
    [3, 190, 20],
    [4, 180, 35],
    [5, 160, 10],
    [6, 110, 15],
  ]
  for (const [p, minutes, length] of today) {
    const start = ago(minutes)
    // Una terminada sin enviar, para ver la advertencia.
    const unsent: Partial<Consultation> =
      p === 5 ? { status: 'terminada', sentAt: undefined, sentTo: undefined } : {}
    await add(
      `t${p}`,
      p,
      start,
      { total: 3, selected: 3 },
      { ...sent(start, length), ...unsent, reason: 'Control' },
    )
  }
  // De hace dos días, terminada recién: va primera en Terminadas (#124).
  await add(
    't7',
    7,
    at(2, 11, 0),
    { total: 3, selected: 3 },
    { ...sent(at(2, 11, 0), 8), sentAt: ago(5).toISOString(), finishedAt: ago(5).toISOString() },
  )
  // Enviados de otros días, para el seguimiento (#125): sin respuesta, rebotados, respondidos y a mano.
  const tracked: [patient: number, daysAgo: number, state?: 'respondida' | 'rebotada' | 'confirmada'][] = [
    [8, 1, 'rebotada'],
    [9, 2],
    [10, 3, 'respondida'],
    [11, 4, 'confirmada'],
    [12, 6, 'respondida'],
    [13, 9],
  ]
  for (const [p, daysAgo, state] of tracked) {
    const start = at(daysAgo, 11, 0)
    const more = sent(start, 20)
    const later = new Date(Date.parse(more.sentAt!) + (state === 'rebotada' ? 2_000 : 3 * 3_600_000))
    await add(
      `s${p}`,
      p,
      start,
      { total: 2, selected: 2 },
      {
        ...more,
        sentTo: state === 'rebotada' ? `paciente${p + 1}@ejemplo.co` : `paciente${p + 1}@ejemplo.cl`,
        reason: 'Control',
        ...(state ? { delivery: { state, at: later.toISOString() } } : {}),
        ...(state === 'respondida' ? { mailThreads: [`respuesta-${Date.parse(more.sentAt!)}`] } : {}),
      },
    )
  }
  await add(
    'e0',
    0,
    at(120, 9, 0),
    { total: 4, selected: 4 },
    { ...sent(at(120, 9, 0), 30), reason: 'Control de reflujo' },
  )
  await add(
    'e1',
    0,
    at(300, 9, 0),
    { total: 2, selected: 2 },
    {
      ...sent(at(300, 9, 0), 30),
      status: 'terminada',
      sentAt: undefined,
      sentTo: undefined,
      reason: 'Disfonía',
    },
  )
}
