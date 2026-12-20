import { describe, expect, it } from 'vitest'
import { MemoryCloud } from '../adapters/memory/MemoryCloud'
import { MemoryStorage } from '../adapters/memory/MemoryStorage'
import { MemorySyncState } from '../adapters/memory/MemorySyncState'
import { fakeRuns } from '../test/fakeRun'
import { makePatient } from '../test/storageContract'
import { cleanRun } from '../domain/run'
import { runBackup, SyncingStorage } from './backup'
import { buildPlan, commitImport, scanFiles, withAssignments, type SourceFile } from './historyImport'
import { runPull } from './pull'

const today = new Date(2026, 11, 20)
const runs = fakeRuns(4, 11)
const [runAna, runPedro, runMedico, runOtro] = runs
const bodyOf = (run: string) => Number(cleanRun(run).slice(0, -1))

/**
 * Carpeta ficticia: el "PDF" es su propio texto (el extractor de prueba lo devuelve tal cual).
 * Así se prueba la lógica sin depender de pdf.js.
 */
function file(path: string, text: string, lastModified = new Date(2020, 0, 1).getTime()): SourceFile {
  const bytes = new TextEncoder().encode(text)
  return {
    path,
    name: path.split('/').at(-1)!,
    lastModified,
    read: async () => bytes.buffer.slice(0) as ArrayBuffer,
  }
}
const extractText = async (data: ArrayBuffer) => {
  const text = new TextDecoder().decode(data)
  if (text.startsWith('ROTO')) throw new Error('PDF dañado')
  return text
}
const firma = `Dra. Ficticia · RUT ${runMedico}`
const informe = (name: string, run: string, date: string, extra = '') =>
  `INFORME DE NASOFIBROSCOPIA\nPaciente: ${name}   RUN: ${run}\nFecha: ${date}\n${extra}\n${firma}`

function folder() {
  return [
    file('2021/ana.pdf', informe('Ana Ficticia', runAna, '03/05/2021')),
    file('2022/marzo/ANA FICTICIA control.pdf', informe('ANA FICTICIA', runAna, '10/03/2022')),
    file('copias/ana.pdf', informe('Ana Ficticia', runAna, '03/05/2021')), // copia exacta
    file('pedro.pdf', informe('Pedro Inventado', runPedro, '01/02/2020')),
    file('escaneado.pdf', ''),
    file('sin run.pdf', `Paciente: Sofía Ficticia\nFecha: 01/01/2021\nTexto del informe.\n${firma}`),
    file('roto.pdf', 'ROTO'),
    file('notas.docx', 'no es pdf'),
    { ...file('sin permiso.pdf', ''), read: () => Promise.reject(new Error('sin permiso')) },
  ]
}

async function scanned(files = folder()) {
  return scanFiles(files, { extractText, kinds: ['Nasofibroscopía'], today })
}

describe('importar historial', () => {
  it('lee solo los PDF, sin importar en qué subcarpeta estén', async () => {
    const scan = await scanned()
    expect(scan.reports).toHaveLength(8)
    expect(scan.skipped).toBe(1)
    expect(scan.reports[0].kind).toBe('Nasofibroscopía')
  })

  it('agrupa por RUN, ignora el RUN del médico, deja lo dudoso para revisar y no repite copias', async () => {
    const store = new MemoryStorage()
    const plan = await buildPlan(store, await scanned(), 'perfil-1')

    expect(plan.ignoredRuns).toEqual([bodyOf(runMedico)])
    expect(plan.patients.map((p) => [p.name, p.runBody, p.reports.map((r) => r.date)])).toEqual([
      ['Ana Ficticia', bodyOf(runAna), ['2022-03-10', '2021-05-03']],
      ['Pedro Inventado', bodyOf(runPedro), ['2020-02-01']],
    ])
    expect(plan.duplicates.map((d) => d.file.path)).toEqual(['copias/ana.pdf'])
    expect(plan.review.map((r) => [r.report.file.path, r.problem])).toEqual([
      ['escaneado.pdf', 'sin-texto'],
      ['sin run.pdf', 'sin-run'],
      ['roto.pdf', 'no-se-pudo-abrir'],
      ['sin permiso.pdf', 'no-se-pudo-abrir'],
    ])
    expect(plan.review[1].suggestedName).toBe('Sofía Ficticia')
  })

  it('con dos RUN sin rótulo y ninguno repetido, pide revisar con ambos como opciones', async () => {
    const store = new MemoryStorage()
    const scan = await scanned([file('dos.pdf', `Texto largo del informe ficticio ${runAna} y ${runOtro}`)])
    const plan = await buildPlan(store, scan, undefined)
    expect(plan.review[0]).toMatchObject({
      problem: 'varios-run',
      candidates: [bodyOf(runAna), bodyOf(runOtro)],
    })
  })

  it('usa la ficha que ya existe en el perfil y no repite lo ya importado', async () => {
    const local = new MemoryStorage()
    const existing = makePatient({
      runBody: bodyOf(runAna),
      name: 'Ana Ya Registrada',
      profileId: 'perfil-1',
    })
    await local.savePatient(existing)
    const plan = await buildPlan(local, await scanned(), 'perfil-1')
    const ana = plan.patients.find((p) => p.runBody === bodyOf(runAna))!
    expect(ana).toMatchObject({ name: 'Ana Ya Registrada', existingId: existing.id })

    await commitImport(local, plan.patients, { profileId: 'perfil-1', now: today })
    const again = await buildPlan(local, await scanned(), 'perfil-1')
    expect(again.patients).toEqual([])
    expect(again.duplicates).toHaveLength(4)
  })

  it('suma lo asignado a mano y deja fuera lo que no se asignó', async () => {
    const plan = await buildPlan(new MemoryStorage(), await scanned(), 'perfil-1')
    const sinRun = plan.review.find((r) => r.problem === 'sin-run')!
    const escaneado = plan.review.find((r) => r.problem === 'sin-texto')!
    const final = withAssignments(
      plan,
      new Map([
        [sinRun.report, { runBody: bodyOf(runOtro), name: 'Sofía Ficticia' }],
        [escaneado.report, { runBody: bodyOf(runPedro), name: '' }],
      ]),
    )
    expect(final.map((p) => [p.name, p.reports.length])).toEqual([
      ['Ana Ficticia', 2],
      ['Pedro Inventado', 2],
      ['Sofía Ficticia', 1],
    ])
    expect(plan.patients.find((p) => p.name === 'Pedro Inventado')!.reports).toHaveLength(1) // no muta
  })

  it('guarda pacientes y consultas antiguas con su PDF, los sube a Drive y otro PC los trae', async () => {
    const cloud = new MemoryCloud()
    const other = new MemoryCloud()
    cloud.shareWith(other)
    const local = new MemoryStorage()
    const sync = new MemorySyncState()
    const store = new SyncingStorage(local, sync)

    const plan = await buildPlan(store, await scanned(), 'perfil-1')
    const progress: number[] = []
    const r = await commitImport(store, plan.patients, {
      profileId: 'perfil-1',
      now: today,
      onProgress: (done) => progress.push(done),
    })
    expect(r).toEqual({ patients: 2, reports: 3, errors: [] })
    expect(progress.at(-1)).toBe(3)

    const [ana] = await local.listPatients('perfil-1')
    const consultas = await local.listConsultations(ana.id)
    expect(consultas.map((c) => [c.date, c.status, c.kind, c.imported?.fileName])).toEqual([
      ['2022-03-10', 'terminada', 'Nasofibroscopía', 'ANA FICTICIA control.pdf'],
      ['2021-05-03', 'terminada', 'Nasofibroscopía', 'ana.pdf'],
    ])
    expect(await (await local.getReportFile(consultas[0].id))!.text()).toContain('ANA FICTICIA')

    const ctx = { store: local, sync, cloud, profileName: () => 'Dra Ficticia' }
    expect(await runBackup(ctx)).toMatchObject({ failed: 0 })
    const pdfs = await cloud.listFiles({ namePrefix: 'ANA' })
    expect(pdfs.map((f) => f.name)).toEqual(['ANA FICTICIA control.pdf'])

    // Otro PC: trae la consulta y su PDF.
    const local2 = new MemoryStorage()
    const pulled = await runPull({ local: local2, sync: new MemorySyncState(), cloud: other })
    expect(pulled).toMatchObject({ consultations: 3 })
    expect(pulled.incomplete).toBeFalsy()
    expect(await (await local2.getReportFile(consultas[0].id))!.text()).toContain('ANA FICTICIA')
  })

  it('no crea un paciente sin nombre', async () => {
    const store = new MemoryStorage()
    const r = await commitImport(store, [{ runBody: bodyOf(runOtro), name: '  ', reports: [] }], {
      profileId: 'perfil-1',
    })
    expect(r.errors).toHaveLength(1)
    expect(await store.listPatients()).toEqual([])
  })
})
