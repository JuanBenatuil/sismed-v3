// Conexión con Google Identity Services, modelo de token, sin backend (ADR 0002, PoC #4).
// El token dura ~1 h y NO hay refresh token: renovarlo abre una ventanita que se cierra sola
// si la sesión de Google sigue abierta, y solo funciona dentro de un clic del médico.
import { NeedsReconnect } from '../../ports/CloudPort'

/** Client ID público (no es secreto). Proyecto Google Cloud sismed-518215. */
export const CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '116206940947-0n79idabj1n2cktdl36i50mo6mugfsrk.apps.googleusercontent.com'

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
  // Enviar el informe al paciente desde la cuenta del médico (#15). Solo enviar: no lee correos.
  'https://www.googleapis.com/auth/gmail.send',
]

/**
 * Seguimiento de informes enviados (ADR 0019): remitente, fecha y encabezados de los correos, nunca su
 * texto. Se pide aparte, solo a quien lo activa: sin él, todo lo demás funciona igual.
 */
export const TRACK_SCOPE = 'https://www.googleapis.com/auth/gmail.metadata'
const TRACK_KEY = 'sismed.google.seguimiento'
export const trackingGranted = () => localStorage.getItem(TRACK_KEY) === '1'

/**
 * Leer en la app lo que contestó el paciente (ADR 0021). También opcional y aparte. Incluye lo de
 * `TRACK_SCOPE`, y va siempre SIN él: si el acceso trae los dos, Gmail aplica el menor y niega el texto.
 */
export const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const READ_KEY = 'sismed.google.lectura'
export const readingGranted = () => localStorage.getItem(READ_KEY) === '1'

const TOKEN_KEY = 'sismed.google.token'
const EMAIL_KEY = 'sismed.google.email'
const MARGIN_MS = 5 * 60 * 1000

type Token = { accessToken: string; expiresAt: number }
type TokenResponse = { access_token: string; expires_in: number | string; scope?: string; error?: string }
type TokenRequest = { prompt: string; scope: string; login_hint?: string; include_granted_scopes?: boolean }
type TokenClient = { requestAccessToken(o: TokenRequest): void }
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient(o: {
        client_id: string
        scope: string
        callback: (r: TokenResponse) => void
        error_callback: (e: { type: string }) => void
      }): TokenClient
      revoke(token: string, done: () => void): void
    }
  }
}

const listeners = new Set<() => void>()
export function onAuthChange(fn: () => void) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
const notify = () => listeners.forEach((fn) => fn())

export function connectedEmail(): string | null {
  return localStorage.getItem(EMAIL_KEY)
}

function readToken(): Token | null {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null')
  } catch {
    return null
  }
}

/** Token vigente (con 5 min de margen) o null. */
export function validToken(): string | null {
  const t = readToken()
  return t && t.expiresAt - MARGIN_MS > Date.now() ? t.accessToken : null
}

/** Para el adaptador de Drive: el token o un error que pide un clic. */
export function tokenOrThrow(): string {
  const t = validToken()
  if (!t) throw new NeedsReconnect()
  return t
}

export function invalidateToken() {
  localStorage.removeItem(TOKEN_KEY)
  notify()
}

let gis: Promise<Gis> | null = null
/** Carga el script de Google solo cuando hace falta: sin red la app abre igual. */
export function loadGis(): Promise<Gis> {
  const w = window as unknown as { google?: Gis }
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google)
  gis ??= new Promise<Gis>((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => (w.google ? ok(w.google) : fail(new Error('Google no respondió')))
    s.onerror = () => {
      gis = null
      fail(new Error('No se pudo cargar Google. Revisa la conexión a internet.'))
    }
    document.head.append(s)
  })
  return gis
}

let client: TokenClient | null = null
let pending: { ok: (t: string) => void; fail: (e: Error) => void; reading: boolean } | null = null

function getClient(g: Gis) {
  client ??= g.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPES.join(' '),
    callback: (r) => {
      const p = pending
      pending = null
      if (r.error || !r.access_token) return p?.fail(new Error(r.error || 'Google no entregó acceso'))
      const has = (scope: string) => Boolean(r.scope?.split(' ').includes(scope))
      if (p?.reading) {
        if (has(READ_SCOPE) && !has(TRACK_SCOPE)) localStorage.setItem(READ_KEY, '1')
        else {
          localStorage.removeItem(READ_KEY)
          // No lo dio: este acceso no sirve ni para el seguimiento. Se sigue con el que había.
          const current = validToken()
          if (current) {
            notify()
            return p.ok(current)
          }
        }
      }
      const t: Token = { accessToken: r.access_token, expiresAt: Date.now() + Number(r.expires_in) * 1000 }
      localStorage.setItem(TOKEN_KEY, JSON.stringify(t))
      // Google deja aceptar unos permisos y otros no. Si no dio este, no se vuelve a pedir solo.
      if (has(TRACK_SCOPE) || has(READ_SCOPE)) localStorage.setItem(TRACK_KEY, '1')
      else if (!p?.reading) localStorage.removeItem(TRACK_KEY)
      notify()
      p?.ok(t.accessToken)
    },
    error_callback: (e) => {
      const p = pending
      pending = null
      p?.fail(new Error(e.type === 'popup_closed' ? 'Se cerró la ventana de Google' : e.type))
    },
  })
  return client
}

/**
 * Pide un token a Google. Debe llamarse dentro de un clic y sin `await` antes,
 * o el navegador bloquea la ventanita. El script ya debe estar cargado (ver `loadGis`).
 */
export function requestToken(
  prompt: '' | 'consent' | 'select_account',
  { tracking = trackingGranted(), reading = readingGranted() } = {},
): Promise<string> {
  const w = window as unknown as { google?: Gis }
  if (!w.google) return Promise.reject(new Error('Google aún no está listo, intenta de nuevo'))
  pending?.fail(new Error('reemplazado'))
  return new Promise((ok, fail) => {
    pending = { ok, fail, reading }
    const email = connectedEmail()
    const extra = reading ? [READ_SCOPE] : tracking ? [TRACK_SCOPE] : []
    getClient(w.google!).requestAccessToken({
      prompt,
      scope: [...SCOPES, ...extra].join(' '),
      ...(email ? { login_hint: email } : {}),
      // Si no, Google suma al acceso los permisos dados antes, y con ellos `gmail.metadata`.
      ...(reading ? { include_granted_scopes: false } : {}),
    })
  })
}

export function rememberEmail(email: string) {
  localStorage.setItem(EMAIL_KEY, email)
  notify()
}

/** Desconecta este PC (no borra nada local ni en Drive). */
export function disconnect() {
  const t = readToken()
  const w = window as unknown as { google?: Gis }
  if (t && w.google) w.google.accounts.oauth2.revoke(t.accessToken, () => {})
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(EMAIL_KEY)
  localStorage.removeItem('sismed.google.folders')
  localStorage.removeItem(TRACK_KEY)
  localStorage.removeItem(READ_KEY)
  notify()
}
