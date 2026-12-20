import { describe, expect, it } from 'vitest'
import { fakeRuns } from '../test/fakeRun'
import {
  analyzeReport,
  dateFromFileName,
  findKind,
  findPatientName,
  findReportDate,
  findRunCandidates,
  nameFromFileName,
} from './historyImport'
import { cleanRun } from './run'

const today = new Date(2026, 11, 20)
const [runA, runB] = fakeRuns(2, 7)
const bodyOf = (run: string) => Number(cleanRun(run).slice(0, -1))

describe('findRunCandidates', () => {
  it('encuentra RUN con puntos y guion, y valida el dígito verificador', () => {
    const text = `Paciente: Ana Ficticia\nRUN: ${runA}\nOtro número: 12.345.678-9`
    expect(findRunCandidates(text)).toEqual([{ body: bodyOf(runA), labeled: true }])
  })

  it('sin guion solo lo acepta junto a su rótulo (un número suelto puede ser un teléfono)', () => {
    const plain = cleanRun(runA)
    expect(findRunCandidates(`Teléfono ${plain}`)).toEqual([])
    expect(findRunCandidates(`RUT ${plain}`)).toEqual([{ body: bodyOf(runA), labeled: true }])
    expect(findRunCandidates(`Historia: ${plain}`)).toEqual([{ body: bodyOf(runA), labeled: true }])
  })

  it('marca cuáles vienen sin rótulo', () => {
    const text = `RUN ${runA}\n\nDr. Ficticio · ${runB}`
    expect(findRunCandidates(text)).toEqual([
      { body: bodyOf(runA), labeled: true },
      { body: bodyOf(runB), labeled: false },
    ])
  })

  it('acepta el RUN pegado a la palabra siguiente', () => {
    expect(findRunCandidates(`RUN: ${runA}Fecha: 01/02/2021`)).toHaveLength(1)
  })
})

describe('findReportDate', () => {
  it('prefiere la fecha junto a "Fecha" y no la de nacimiento', () => {
    const text = 'Fecha de nacimiento: 10/01/1980\nOtra 02/02/2019\nFecha del examen: 3/5/2021'
    expect(findReportDate(text, today)).toBe('2021-05-03')
  })

  it('sin rótulo usa la primera que no sea de nacimiento', () => {
    expect(findReportDate('Nac. 10/01/1980 Santiago, 15 de marzo de 2022', today)).toBe('2022-03-15')
  })

  it('entiende varios formatos y descarta fechas imposibles o futuras', () => {
    expect(findReportDate('Fecha: 2020-11-30', today)).toBe('2020-11-30')
    expect(findReportDate('Fecha: 31/02/2020', today)).toBeUndefined()
    expect(findReportDate('Fecha: 01/01/2030', today)).toBeUndefined()
    expect(findReportDate('Fecha: 5-6-19', today)).toBe('2019-06-05')
    expect(findReportDate('Fecha: 7 setiembre 2018', today)).toBe('2018-09-07')
  })
})

describe('nombre', () => {
  it('lee el nombre junto a "Paciente:" hasta el siguiente dato', () => {
    expect(findPatientName(`Paciente: ANA MARÍA FICTICIA   RUN: ${runA}`)).toBe('Ana María Ficticia')
    expect(findPatientName('Nombre del paciente: Pedro Inventado Soto\nEdad: 40')).toBe(
      'Pedro Inventado Soto',
    )
    expect(findPatientName(`Paciente: Pedro Inventado Edad 40`)).toBe('Pedro Inventado')
  })

  it('no acepta una sola palabra', () => {
    expect(findPatientName('Paciente: Pedro\n')).toBeUndefined()
  })

  it('sugiere un nombre desde el archivo sin números ni palabras comunes', () => {
    expect(nameFromFileName(`Informe_Ana_Ficticia_${cleanRun(runA)}_2021-05-03.pdf`)).toBe('Ana Ficticia')
    expect(nameFromFileName('scan0001.pdf')).toBeUndefined()
  })

  it('saca la fecha del nombre del archivo', () => {
    expect(dateFromFileName('2021-05-03 informe.pdf', today)).toBe('2021-05-03')
    expect(dateFromFileName('informe_03_05_2021.pdf', today)).toBeUndefined()
    expect(dateFromFileName('informe 03-05-2021.pdf', today)).toBe('2021-05-03')
  })
})

describe('analyzeReport', () => {
  it('usa el texto si puede, y si no, el archivo', () => {
    const lastModified = new Date(2020, 0, 9).getTime()
    const facts = analyzeReport(
      `Paciente: Ana Ficticia RUN: ${runA}\nTexto suficiente del informe.`,
      'Ana 2019-04-01.pdf',
      lastModified,
      today,
    )
    expect(facts).toMatchObject({
      runs: [{ body: bodyOf(runA), labeled: true }],
      name: 'Ana Ficticia',
      date: '2019-04-01',
      dateSource: 'nombre del archivo',
      noText: false,
    })
    expect(analyzeReport('', 'scan.pdf', lastModified, today)).toMatchObject({
      noText: true,
      date: '2020-01-09',
      dateSource: 'fecha del archivo',
    })
  })

  it('reconoce el tipo de examen por las plantillas del perfil', () => {
    expect(findKind('INFORME DE NASOFIBROSCOPIA', ['Laringoscopía', 'Nasofibroscopía'])).toBe(
      'Nasofibroscopía',
    )
    expect(findKind('otro', ['Nasofibroscopía'])).toBeUndefined()
  })
})
