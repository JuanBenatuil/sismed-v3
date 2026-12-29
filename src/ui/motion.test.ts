import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { animateList } from './motion'

type Call = { id: string; from: Keyframe; frames: Keyframe[]; duration: number; delay?: number }

let calls: Call[]
let rowHeight: number
let columns: number
let reduced: boolean

beforeEach(() => {
  calls = []
  rowHeight = 50
  columns = 1
  reduced = false
  // jsdom no mide ni anima: cada elemento ocupa el lugar que le toca en una grilla de `columns` columnas.
  const place = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el)
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.tagName === 'OL' ? 300 : 300 + Math.floor(place(this) / columns) * rowHeight
  })
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return this.tagName === 'OL' ? 900 : 900 + (place(this) % columns) * 100
  })
  HTMLElement.prototype.animate = function (this: HTMLElement, frames, options) {
    calls.push({
      id: this.id,
      from: (frames as Keyframe[])[0],
      frames: frames as Keyframe[],
      duration: (options as KeyframeAnimationOptions).duration as number,
      delay: (options as KeyframeAnimationOptions).delay,
    })
    return {} as Animation
  }
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate
})

const row = (id: string) => Object.assign(document.createElement('li'), { id })

function setup(...ids: string[]) {
  const list = document.createElement('ol')
  list.append(...ids.map(row))
  const stop = animateList(180)(list)!
  const get = (id: string) => [...list.children].find((c) => c.id === id)!
  return { list, stop, get }
}

describe('animateList', () => {
  it('la foto nueva aparece primero y las demás le hacen espacio un poco después, una tras otra', async () => {
    const { list } = setup('a', 'b')
    list.prepend(row('c'))
    await Promise.resolve()
    expect(calls.map((c) => [c.id, c.from.transform, c.delay, c.duration])).toEqual([
      ['c', 'scale(0.94)', undefined, 180],
      ['a', 'translate(0px, -50px)', 90, 240],
      ['b', 'translate(0px, -50px)', 102, 240],
    ])
  })

  it('en la grilla, la que baja de fila sale por un lado y entra por el otro', async () => {
    columns = 2
    const { list } = setup('a', 'b')
    list.prepend(row('c'))
    await Promise.resolve()
    expect(calls.find((c) => c.id === 'b')!.frames.map((f) => [f.transform, f.opacity])).toEqual([
      ['translate(100px, -50px)', 1],
      ['translate(112px, -50px)', 0],
      ['translate(-12px, 0px)', 0],
      ['none', 1],
    ])
  })

  it('con muchas fotos, la espera deja de crecer', async () => {
    const { list } = setup(...Array.from({ length: 30 }, (_, i) => `f${i}`))
    list.prepend(row('c'))
    await Promise.resolve()
    expect(Math.max(...calls.map((c) => (c.delay ?? 0) + c.duration))).toBeLessThanOrEqual(450)
  })

  it('la que se está ordenando pasa por encima', async () => {
    const { list, get } = setup('a', 'b')
    document.body.append(list)
    const button = get('b').appendChild(document.createElement('button'))
    button.focus()
    list.append(get('a'))
    await Promise.resolve()
    expect(calls.map((c) => [c.id, c.from.zIndex])).toEqual([
      ['b', 1],
      ['a', 0],
    ])
  })

  it('al ordenar, solo se deslizan las que cambian de lugar', async () => {
    const { list, get } = setup('a', 'b', 'c')
    list.insertBefore(get('c'), get('b'))
    await Promise.resolve()
    expect(calls.map((c) => [c.id, c.from.transform])).toEqual([
      ['c', 'translate(0px, 50px)'],
      ['b', 'translate(0px, -50px)'],
    ])
  })

  it('al quitar una, las de abajo suben a su lugar', async () => {
    const { get } = setup('a', 'b', 'c')
    get('a').remove()
    await Promise.resolve()
    expect(calls.map((c) => [c.id, c.from.transform])).toEqual([
      ['b', 'translate(0px, 50px)'],
      ['c', 'translate(0px, 50px)'],
    ])
  })

  it('al abrir una lista con fotos no se mueve nada; la primera foto sí aparece', () => {
    setup('a', 'b')
    expect(calls).toEqual([])
    setup('c')
    expect(calls.map((c) => c.id)).toEqual(['c'])
  })

  it('mide de nuevo al cambiar el tamaño de la ventana', async () => {
    const { list } = setup('a', 'b')
    rowHeight = 80
    window.dispatchEvent(new Event('resize'))
    list.prepend(row('c'))
    await Promise.resolve()
    expect(calls.map((c) => c.from.transform)).toEqual([
      'scale(0.94)',
      'translate(0px, -80px)',
      'translate(0px, -80px)',
    ])
  })

  it('con las animaciones de Windows apagadas no mueve nada', async () => {
    reduced = true
    const { list } = setup('a')
    list.prepend(row('b'))
    await Promise.resolve()
    expect(calls).toEqual([])
  })

  it('deja de mirar la lista al cerrarse', async () => {
    const { list, stop } = setup('a', 'b')
    stop()
    list.prepend(row('c'))
    await Promise.resolve()
    expect(calls).toEqual([])
  })
})
