// La app instalada se abre ocupando toda la pantalla del computador (#73).
// Solo en modo app (ventana propia); en una pestaña del navegador el sitio no puede ni debe
// cambiar el tamaño de la ventana. Usa el área disponible, así la barra de tareas sigue visible.
export function fillScreen(win: Window = window): void {
  if (!win.matchMedia?.('(display-mode: standalone)').matches) return
  const { availWidth, availHeight } = win.screen
  if (win.outerWidth >= availWidth && win.outerHeight >= availHeight) return
  try {
    win.moveTo(0, 0)
    win.resizeTo(availWidth, availHeight)
  } catch {
    // Si el navegador no lo permite, la app sigue igual con el tamaño que tenga.
  }
}
