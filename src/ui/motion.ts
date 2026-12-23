/** Las animaciones están apagadas en Windows (docs/DISENO.md §10). */
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

const EASING = 'ease-out'

const appear = (el: Element, duration: number) =>
  el.animate?.(
    [
      { opacity: 0, transform: 'scale(0.9)' },
      { opacity: 1, transform: 'none' },
    ],
    {
      duration,
      easing: EASING,
    },
  )

/**
 * `ref` para una lista de fotos: la que se agrega aparece y las que cambian de lugar se deslizan. Solo
 * mueve la imagen de algo que ya pasó: no espera ni bloquea la captura, el teclado ni el guardado.
 */
export function animateList(duration: number) {
  return (list: HTMLElement | null) => {
    if (!list) return
    // Posición dentro de la lista: no depende del desplazamiento ni de una animación a medio camino.
    const measure = () =>
      new Map(
        ([...list.children] as HTMLElement[]).map((el) => [
          el,
          { x: el.offsetLeft - list.offsetLeft, y: el.offsetTop - list.offsetTop },
        ]),
      )
    let places = measure()
    // La lista se crea junto con la primera foto. Si ya trae varias, se está abriendo: nada se mueve.
    if (places.size === 1 && !reducedMotion()) appear(list.children[0], duration)

    const watch = new MutationObserver(() => {
      const next = measure()
      if (!reducedMotion())
        for (const [el, now] of next) {
          const was = places.get(el)
          if (!was) appear(el, duration)
          else if (was.x !== now.x || was.y !== now.y)
            el.animate?.(
              [
                { transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` },
                { transform: 'translate(0px, 0px)' },
              ],
              { duration, easing: EASING },
            )
        }
      places = next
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
