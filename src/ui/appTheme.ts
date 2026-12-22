/** Modo claro u oscuro, por computador (no viaja en el perfil). Colores en theme/tokens.css. */
export type Theme = 'light' | 'dark'

const KEY = 'sismed.theme'
/** Color de la barra de la ventana instalada: el del menú lateral (--navy). */
const BAR: Record<Theme, string> = { light: '#12436B', dark: '#0C2438' }

export function loadTheme(): Theme {
  return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'
}

export function applyTheme(theme = loadTheme()) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme])
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(KEY, theme)
  applyTheme(theme)
}
