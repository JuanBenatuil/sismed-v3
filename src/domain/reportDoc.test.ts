import { describe, expect, it } from 'vitest'
import { DEFAULT_REPORT_TEMPLATE } from './reportTemplate'
import {
  listNumbers,
  parseInline,
  parseReport,
  plainText,
  serializeReport,
  unfilledParts,
  type Block,
} from './reportDoc'

const roundTrip = (blocks: Block[]) => parseReport(serializeReport(blocks))

describe('reportDoc', () => {
  it('lee subtítulos, negrita, cursiva, subrayado, listas y sangría', () => {
    const text = [
      '## Hallazgos',
      '**Nariz:** septum *central*, ++sin++ lesiones.',
      '\tSangría de un nivel.',
      '- Fosas nasales',
      '\t- Mucosa rosada',
      '1. Control en 6 meses',
      '2. Fonoterapia',
    ].join('\n')
    expect(parseReport(text)).toEqual([
      { type: 'h', runs: [{ text: 'Hallazgos' }] },
      {
        type: 'p',
        indent: 0,
        runs: [
          { text: 'Nariz:', b: true },
          { text: ' septum ' },
          { text: 'central', i: true },
          { text: ', ' },
          { text: 'sin', u: true },
          { text: ' lesiones.' },
        ],
      },
      { type: 'p', indent: 1, runs: [{ text: 'Sangría de un nivel.' }] },
      { type: 'ul', level: 0, runs: [{ text: 'Fosas nasales' }] },
      { type: 'ul', level: 1, runs: [{ text: 'Mucosa rosada' }] },
      { type: 'ol', level: 0, runs: [{ text: 'Control en 6 meses' }] },
      { type: 'ol', level: 0, runs: [{ text: 'Fonoterapia' }] },
    ])
  })

  it('un texto antiguo sin formato se lee como lo leía el PDF', () => {
    expect(parseReport('Nariz: permeable.\n\nCONCLUSIÓN: normal\n1) Control.')).toEqual([
      { type: 'p', indent: 0, runs: [{ text: 'Nariz:', b: true }, { text: ' permeable.' }] },
      { type: 'p', indent: 0, runs: [] },
      { type: 'h', runs: [{ text: 'Conclusión' }] },
      { type: 'p', indent: 0, runs: [{ text: 'normal' }] },
      { type: 'ol', level: 0, runs: [{ text: 'Control.' }] },
    ])
  })

  it('escribir y volver a leer deja el mismo informe', () => {
    const blocks: Block[] = [
      { type: 'h', runs: [{ text: 'Conclusión' }] },
      { type: 'p', indent: 2, runs: [{ text: 'a*b+c\\d ', b: true }, { text: 'normal' }] },
      { type: 'p', indent: 0, runs: [] },
      { type: 'p', indent: 0, runs: [{ text: '- no es lista' }] },
      { type: 'p', indent: 0, runs: [{ text: '## no es subtítulo' }] },
      { type: 'ol', level: 0, runs: [{ text: 'uno' }] },
      { type: 'ol', level: 1, runs: [{ text: 'uno.uno', i: true, u: true }] },
      { type: 'ol', level: 0, runs: [{ text: 'dos' }] },
    ]
    expect(roundTrip(blocks)).toEqual(blocks)
  })

  it('un informe nuevo sin formato no se reinterpreta como antiguo', () => {
    const blocks: Block[] = [{ type: 'p', indent: 0, runs: [{ text: 'Nariz: normal' }] }]
    expect(roundTrip(blocks)).toEqual(blocks)
    const plain: Block[] = [{ type: 'p', indent: 0, runs: [{ text: 'Sin hallazgos' }] }]
    expect(serializeReport(plain)).toBe('Sin hallazgos')
  })

  it('numera las listas por nivel y reinicia al cortarse', () => {
    const blocks = parseReport('1. a\n2. b\n\t1. b1\n3. c\n\nTexto\n1. otra')
    expect(listNumbers(blocks)).toEqual([1, 2, 1, 3, undefined, undefined, 1])
    expect(serializeReport(blocks)).toBe('1. a\n2. b\n\t1. b1\n3. c\n\nTexto\n1. otra')
  })

  it('nunca deja HTML: las etiquetas son texto', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ text: '<img src=x onerror=alert(1)>' }])
    expect(plainText(parseReport('## Hola\n**x**'))).toBe('Hola\nx')
  })
})

describe('unfilledParts', () => {
  it('nombra lo que quedó sin escribir en la plantilla', () => {
    expect(unfilledParts(DEFAULT_REPORT_TEMPLATE)).toEqual([
      'Fosas nasales',
      'Rinofaringe',
      'Laringe',
      'Conclusión',
      'Indicaciones',
    ])
    expect(unfilledParts('Cuerdas vocales:\n\nEpiglotis: normal')).toEqual([])
    expect(unfilledParts('Cuerdas vocales:\n\n## Conclusión\n1. Normal')).toEqual(['Cuerdas vocales'])
  })
  it('un informe completo no avisa', () => {
    expect(unfilledParts('')).toEqual([])
    expect(
      unfilledParts('## Hallazgos\n- **Laringe:**\n\t- móvil\n- **Fosas:** libres\n\nSe indica:\n1. Control'),
    ).toEqual([])
  })
})

describe('texto pegado con saltos a mitad de frase', () => {
  const pasted = `## Sugerencias
1. Control en un mes.
2. Se recomienda complementar con un estudio dinámico para
revisar la estructura de base.
3. Control con resultados.`

  it('une la línea cortada y la numeración sigue', () => {
    const blocks = parseReport(pasted)
    expect(listNumbers(blocks)).toEqual([undefined, 1, 2, 3])
    expect(plainText(blocks)).toContain('dinámico para revisar la estructura')
  })

  it('no une líneas cortas, terminadas en punto ni rótulos', () => {
    const text = `Fosas permeables\nlaringe normal
Una línea bastante larga que sí termina con su punto final.\notra cosa
Una línea bastante larga que no lleva ningún punto al final\nglotis: normal`
    expect(parseReport(text)).toHaveLength(6)
  })

  it('una lista interrumpida puede seguir en el número escrito', () => {
    const blocks = parseReport('1. Uno\nUna aclaración.\n2. Dos')
    expect(listNumbers(blocks)).toEqual([1, undefined, 2])
    expect(listNumbers(parseReport(serializeReport(blocks)))).toEqual([1, undefined, 2])
  })
})
