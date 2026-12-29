/** Las animaciones están apagadas en Windows (docs/DISENO.md §10). */
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

type Place = { x: number; y: number }

/** Cuánto esperan las demás a la foto que entra, cuánto más cada una respecto de la anterior, y cuánto tardan. */
const FOLLOW = { delay: 90, step: 12, steps: 8, duration: 240 }
/** La que cambia de fila sale un poco por un lado y entra por el otro, sin cruzar sobre las demás. */
const NUDGE = 12

/** Cómo llega a su nuevo lugar una foto que ya estaba en la lista; nada si no cambió de lugar. */
function moveFrames(was: Place, now: Place, onTop: boolean): Keyframe[] | undefined {
  if (was.x === now.x && was.y === now.y) return
  const zIndex = onTop ? 1 : 0
  const x = was.x - now.x
  const y = was.y - now.y
  if (x && y) {
    const out = y < 0 ? NUDGE : -NUDGE
    return [
      { transform: `translate(${x}px, ${y}px)`, opacity: 1 },
      { transform: `translate(${x + out}px, ${y}px)`, opacity: 0, offset: 0.5 },
      { transform: `translate(${-out}px, 0px)`, opacity: 0, offset: 0.5 },
      { transform: 'none', opacity: 1 },
    ]
  }
  return [
    { transform: `translate(${x}px, ${y}px)`, zIndex },
    { transform: 'none', zIndex },
  ]
}

/**
 * `ref` para una lista de fotos: la que se agrega aparece primero y las que cambian de lugar la siguen,
 * deslizándose. Solo mueve la imagen de algo que ya pasó: no espera ni bloquea la captura, el teclado
 * ni el guardado.
 */
export function animateList(duration: number) {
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
      const entering = [...places.keys()].some((el) => !before.has(el))
      let followers = 0
      for (const [el, now] of places) {
        const was = before.get(el)
        if (!was) {
          // El último cuadro es el estado normal del elemento. Va por encima de las que todavía no salen.
          el.animate?.(
            [
              { opacity: 0, transform: 'scale(0.94)', zIndex: 1 },
              { opacity: 1, transform: 'none', zIndex: 1 },
            ],
            { duration, easing: 'ease-out' },
          )
          continue
        }
        const frames = moveFrames(was, now, el.contains(document.activeElement))
        if (!frames) continue
        // Sin una foto entrando no hay a quién esperar: ordenar o quitar responde de inmediato.
        if (!entering) el.animate?.(frames, { duration, easing: 'ease-out' })
        else
          el.animate?.(frames, {
            duration: FOLLOW.duration,
            delay: FOLLOW.delay + Math.min(followers++, FOLLOW.steps) * FOLLOW.step,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            // Mientras espera se queda donde estaba.
            fill: 'backwards',
          })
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
