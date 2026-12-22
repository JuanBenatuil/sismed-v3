/** Tema y tamaño de letra, por computador (no viajan en el perfil). Valores en theme/tokens.css. */
export type Theme = 'light' | 'dark' | 'auto'

const KEY = 'sismed.theme'
/** Color de la barra de la ventana instalada: el del menú lateral (--navy). */
const BAR: Record<'light' | 'dark', string> = { light: '#12436B', dark: '#0C2438' }

/** 'auto' sigue el tema de Windows. */
const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)')

export function loadTheme(): Theme {
  const v = localStorage.getItem(KEY)
  return v === 'dark' || v === 'auto' ? v : 'light'
}

export function applyTheme(theme = loadTheme()) {
  const shown = theme === 'auto' ? (systemDark()?.matches ? 'dark' : 'light') : theme
  document.documentElement.dataset.theme = shown
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[shown])
}

/** Si Windows cambia de tema con la app abierta, "Automático" cambia al momento. */
export function watchSystemTheme() {
  systemDark()?.addEventListener('change', () => applyTheme())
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
