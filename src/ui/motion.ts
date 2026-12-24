/** Las animaciones están apagadas en Windows (docs/DISENO.md §10). */
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

type Place = { x: number; y: number }

/** De dónde parte una foto que ya estaba en la lista; nada si no cambió de lugar. */
function startFrame(was: Place, now: Place, onTop: boolean): Keyframe | undefined {
  if (was.x === now.x && was.y === now.y) return
  // En la grilla, la que pasa a otra fila cruzaría en diagonal sobre las demás: aparece en su lugar.
  if (was.x !== now.x && was.y !== now.y) return { opacity: 0 }
  return { transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)`, zIndex: onTop ? 1 : 0 }
}

/**
 * `ref` para una lista de fotos: la que se agrega aparece y las que cambian de lugar se deslizan. Solo
 * mueve la imagen de algo que ya pasó: no espera ni bloquea la captura, el teclado ni el guardado.
 */
export function animateList(duration: number) {
  const play = (el: HTMLElement, from: Keyframe) =>
    // El último cuadro es el estado normal del elemento, salvo la altura, que se mantiene hasta el final.
    el.animate?.([from, 'zIndex' in from ? { transform: 'none', zIndex: from.zIndex } : {}], {
      duration,
      easing: 'ease-out',
    })
  return (list: HTMLElement | null) => {
    if (!list) return
    // Posición dentro de la lista: no depende del desplazamiento ni de una animación a medio camino.
    const measure = () =>
      new Map(
        ([...list.children] as HTMLElement[]).map((el): [HTMLElement, Place] => [
          el,
          { x: el.offsetLeft - list.offsetLeft, y: el.offsetTop - list.offsetTop },
        ]),
      )
    const move = (before: Map<HTMLElement, Place>) => {
      if (reducedMotion()) return
      for (const [el, now] of places) {
        const was = before.get(el)
        const from = was
          ? startFrame(was, now, el.contains(document.activeElement))
          : { opacity: 0, transform: 'scale(0.9)' }
        if (from) play(el, from)
      }
    }
    let places = measure()
    // La lista se crea junto con la primera foto. Si ya trae varias, se está abriendo: nada se mueve.
    if (places.size === 1) move(new Map())

    const watch = new MutationObserver(() => {
      const before = places
      places = measure()
      move(before)
    })
    watch.observe(list, { childList: true })
    const onResize = () => void (places = measure())
    window.addEventListener('resize', onResize)
    return () => {
      watch.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }
}
