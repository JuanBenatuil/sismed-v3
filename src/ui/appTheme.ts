/** Tema y tamaño de letra, por computador (no viajan en el perfil). Valores en theme/tokens.css. */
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

export type TextSize = 'normal' | 'large' | 'xlarge'

const SIZE_KEY = 'sismed.textSize'

export function loadTextSize(): TextSize {
  const v = localStorage.getItem(SIZE_KEY)
  return v === 'large' || v === 'xlarge' ? v : 'normal'
}

export function applyTextSize(size = loadTextSize()) {
  document.documentElement.dataset.text = size
}

export function saveTextSize(size: TextSize) {
  localStorage.setItem(SIZE_KEY, size)
  applyTextSize(size)
}

export function saveTheme(theme: Theme) {
  localStorage.setItem(KEY, theme)
  applyTheme(theme)
}
