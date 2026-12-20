import { describe, expect, it } from 'vitest'
import {
  activeDesign,
  addDesigns,
  BASIC_DESIGN,
  cleanDesign,
  cleanDesigns,
  fichaLabels,
  logoBytes,
  parseDesignFile,
} from './pdfDesign'

const PNG = 'data:image/png;base64,iVBORw0KGgo='

describe('cleanDesign', () => {
  it('limpia textos, colores y logo, y descarta lo que no es diseño', () => {
    const d = cleanDesign({
      id: ' a ',
      name: 'x'.repeat(100),
      headerStyle: 'otro' as never,
      colors: { primary: 'red', accent: '#ABCDEF', onPrimary: '#FFFFFF' },
      brand: '  Centro  ',
      logo: 'https://ejemplo.cl/logo.png',
    })!
    expect(d.id).toBe('a')
    expect(d.name).toHaveLength(40)
    expect(d.headerStyle).toBe('claro')
    expect(d.colors.primary).toBe(BASIC_DESIGN.colors.primary)
    expect(d.colors.accent).toBe('#ABCDEF')
    expect(d.brand).toBe('Centro')
    expect(d.logo).toBeUndefined()
    expect(cleanDesign({ name: 'sin id' })).toBeNull()
    expect(cleanDesign({ id: 'b', logo: PNG })!.logo).toBe(PNG)
  })

  it('no repite ids ni acepta el id del básico', () => {
    expect(cleanDesigns([{ id: 'basico' }, { id: 'a' }, { id: 'a' }]).map((d) => d.id)).toEqual(['a'])
  })
})

describe('parseDesignFile', () => {
  it('lee { designs: [...] }, una lista o un diseño suelto', () => {
    expect(parseDesignFile('{"designs":[{"id":"a"},{"id":"b"}]}')).toHaveLength(2)
    expect(parseDesignFile('[{"id":"a"}]')).toHaveLength(1)
    expect(parseDesignFile('{"id":"a"}')).toHaveLength(1)
  })
  it('avisa si el archivo no sirve', () => {
    expect(() => parseDesignFile('no es json')).toThrow()
    expect(() => parseDesignFile('{"hola":1}')).toThrow()
  })
})

describe('addDesigns y activeDesign', () => {
  it('reemplaza por id y usa el básico si el elegido no existe', () => {
    const a = cleanDesign({ id: 'a', name: 'Uno' })!
    const a2 = cleanDesign({ id: 'a', name: 'Dos' })!
    expect(addDesigns([a], [a2])).toEqual([a2])
    expect(activeDesign([a], 'a')).toBe(a)
    expect(activeDesign([a], 'z')).toBe(BASIC_DESIGN)
    expect(activeDesign(undefined, undefined)).toBe(BASIC_DESIGN)
  })
})

describe('logoBytes', () => {
  it('decodifica el data URL y reconoce el formato', () => {
    const r = logoBytes('data:image/jpeg;base64,/9j/')
    expect(r?.format).toBe('jpg')
    expect(Array.from(r!.bytes)).toEqual([0xff, 0xd8, 0xff])
  })
})

describe('rótulos de la ficha (#57)', () => {
  it('guarda los rótulos limpios y usa los de la app donde falten', () => {
    const d = cleanDesign({ id: 'x', labels: { run: '  Historia ', reason: '   ' } })!
    expect(d.labels).toEqual({ run: 'Historia' })
    expect(fichaLabels(d)).toEqual({ run: 'Historia', reason: 'Motivo' })
    expect(fichaLabels(BASIC_DESIGN)).toEqual({ run: 'RUN', reason: 'Motivo' })
    expect(cleanDesign({ id: 'x', labels: { run: 'R'.repeat(50) } })!.labels!.run).toHaveLength(20)
    expect(cleanDesign({ id: 'x', labels: 'nada' })!.labels).toBeUndefined()
  })
})
