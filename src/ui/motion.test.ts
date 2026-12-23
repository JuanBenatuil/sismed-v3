import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { animateList } from './motion'

type Call = { id: string; from: Keyframe; duration: number }

let calls: Call[]
let rowHeight: number
let reduced: boolean

beforeEach(() => {
  calls = []
  rowHeight = 50
  reduced = false
  // jsdom no mide ni anima: cada elemento ocupa el lugar que le toca en su lista, una fila por elemento.
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.tagName === 'OL') return 300
    return 300 + [...this.parentElement!.children].indexOf(this) * rowHeight
  })
  HTMLElement.prototype.animate = function (this: HTMLElement, frames, options) {
    calls.push({
      id: this.id,
      from: (frames as Keyframe[])[0],
      duration: (options as KeyframeAnimationOptions).duration as number,
    })
    return {} as Animation
  }
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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
  it('la foto nueva aparece y las demás se corren para hacerle espacio', async () => {
    const { list } = setup('a', 'b')
    list.prepend(row('c'))
    await Promise.resolve()
    expect(calls).toEqual([
      { id: 'c', from: { opacity: 0, transform: 'scale(0.9)' }, duration: 180 },
      { id: 'a', from: { transform: 'translate(0px, -50px)' }, duration: 180 },
      { id: 'b', from: { transform: 'translate(0px, -50px)' }, duration: 180 },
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
      'scale(0.9)',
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
