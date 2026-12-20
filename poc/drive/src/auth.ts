// Conexión con Google Identity Services (modelo de token, sin backend).
// El access token dura ~1 h y NO hay refresh token: para renovarlo hay que volver a llamar
// requestAccessToken, que abre un popup (se cierra solo si la sesión Google sigue abierta).
import { log } from './log';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
].join(' ');

type StoredToken = { accessToken: string; expiresAt: number; scope: string };

const TOKEN_KEY = 'poc-drive:token'; // PoC: en localStorage para medir reaperturas. Ver hallazgos.
const EMAIL_KEY = 'poc-drive:email';
const RENEW_MARGIN_MS = 5 * 60 * 1000;

let client: google.accounts.oauth2.TokenClient | null = null;
let pending: { resolve: (t: StoredToken) => void; reject: (e: Error) => void; start: number; motivo: string; prompt: string } | null = null;
const listeners = new Set<() => void>();

export class NeedsReconnect extends Error {
  constructor() {
    super('Hace falta reconectar Google Drive');
  }
}

function notify() {
  listeners.forEach((fn) => fn());
}
export function onAuthChange(fn: () => void) {
  listeners.add(fn);
}

export function getEmail(): string | null {
  return localStorage.getItem(EMAIL_KEY);
}
export function setEmail(email: string) {
  localStorage.setItem(EMAIL_KEY, email);
  notify();
}

function readToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as StoredToken) : null;
  } catch {
    return null;
  }
}

/** Token vigente (con margen de 5 min) o null. Síncrono a propósito. */
export function getValidToken(): StoredToken | null {
  const t = readToken();
  return t && t.expiresAt - RENEW_MARGIN_MS > Date.now() ? t : null;
}

export function tokenMinutesLeft(): number | null {
  const t = readToken();
  return t ? Math.round((t.expiresAt - Date.now()) / 60000) : null;
}

export function invalidateToken(motivo: string) {
  const t = readToken();
  if (t) {
    t.expiresAt = 0;
    localStorage.setItem(TOKEN_KEY, JSON.stringify(t));
  }
  log('token', `invalidado: ${motivo}`);
  notify();
}

export function forgetAccount() {
  const t = readToken();
  if (t) google.accounts.oauth2.revoke(t.accessToken, () => log('token', 'revocado'));
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMAIL_KEY);
  notify();
}

export function initAuth(clientId: string): void {
  client = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    callback: (resp) => {
      const p = pending;
      pending = null;
      if (!p) return;
      const ms = Date.now() - p.start;
      if (resp.error) {
        log('token', `ERROR "${resp.error}" (${resp.error_description ?? ''}) prompt="${p.prompt}" motivo=${p.motivo} ${ms} ms`);
        p.reject(new Error(resp.error));
        return;
      }
      const missing = SCOPES.split(' ').filter((s) => !google.accounts.oauth2.hasGrantedAllScopes(resp, s));
      const t: StoredToken = {
        accessToken: resp.access_token,
        expiresAt: Date.now() + Number(resp.expires_in) * 1000,
        scope: resp.scope,
      };
      localStorage.setItem(TOKEN_KEY, JSON.stringify(t));
      log(
        'token',
        `OK prompt="${p.prompt}" motivo=${p.motivo} en ${ms} ms, dura ${resp.expires_in} s` +
          (missing.length ? ` | FALTAN permisos: ${missing.join(', ')}` : ''),
      );
      notify();
      p.resolve(t);
    },
    error_callback: (err) => {
      const p = pending;
      pending = null;
      if (!p) return;
      log('token', `popup ${err.type} prompt="${p.prompt}" motivo=${p.motivo} ${Date.now() - p.start} ms`);
      p.reject(new Error(err.type));
    },
  });
}

/**
 * Pide un token. DEBE llamarse sin ningún await antes dentro del manejador de un clic,
 * o el navegador bloquea el popup.
 */
export function requestToken(prompt: '' | 'none' | 'consent' | 'select_account', motivo: string): Promise<StoredToken> {
  if (!client) return Promise.reject(new Error('Falta Client ID'));
  if (pending) pending.reject(new Error('reemplazado'));
  const gesture = navigator.userActivation?.isActive ?? 'desconocido';
  log('token', `pidiendo prompt="${prompt}" motivo=${motivo} gesto=${gesture}`);
  return new Promise((resolve, reject) => {
    pending = { resolve, reject, start: Date.now(), motivo, prompt };
    const email = getEmail();
    client!.requestAccessToken({ prompt, ...(email ? { login_hint: email } : {}) });
  });
}

/** Token vigente o renovación con popup. Llamar primero en el manejador del clic. */
export function ensureToken(motivo: string): Promise<string> {
  const t = getValidToken();
  if (t) return Promise.resolve(t.accessToken);
  return requestToken('', motivo).then((x) => x.accessToken);
}
