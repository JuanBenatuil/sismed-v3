import {
  ensureToken, forgetAccount, getEmail, getValidToken, initAuth, invalidateToken,
  NeedsReconnect, onAuthChange, requestToken, setEmail, tokenMinutesLeft,
} from './auth';
import { whoAmI } from './drive';
import { clearLog, log, logAsText, onLog, readLog } from './log';
import { consultaPath } from './paths';
import { makeTextPdf } from './pdf';
import { addLocalProfile, localProfiles, pullProfiles, pushProfiles } from './profiles';
import { enqueue, pending, uploadItem } from './queue';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const CID_KEY = 'poc-drive:client-id';
let perfilSel: string | null = localStorage.getItem('poc-drive:perfil');
let uploading = false;

function clientId(): string {
  return localStorage.getItem(CID_KEY) || import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
}

async function renderEstado() {
  const left = tokenMinutesLeft();
  const valid = getValidToken();
  const n = (await pending()).length;
  const bar = $('estado');
  bar.replaceChildren();
  const add = (text: string, cls: string) => {
    const s = document.createElement('span');
    s.textContent = text;
    s.className = cls;
    bar.append(s);
  };
  add(navigator.onLine ? '● En línea' : '● Sin conexión', navigator.onLine ? 'ok' : 'warn');
  add(getEmail() ? `Cuenta: ${getEmail()}` : 'Sin nube vinculada', getEmail() ? 'ok' : 'warn');
  if (getEmail()) {
    add(valid ? `Drive conectado (${left} min)` : 'Drive: reconectar al próximo clic', valid ? 'ok' : 'warn');
  }
  add(`Pendientes por subir: ${n}`, n ? 'warn' : 'ok');
}

function renderPerfiles() {
  const box = $('perfiles');
  box.replaceChildren();
  for (const p of localProfiles().perfiles) {
    const d = document.createElement('div');
    d.className = 'perfil' + (p.id === perfilSel ? ' sel' : '');
    d.textContent = p.nombre;
    d.addEventListener('click', () => {
      perfilSel = p.id;
      localStorage.setItem('poc-drive:perfil', p.id);
      renderPerfiles();
    });
    box.append(d);
  }
}

function renderLog() {
  $('log').textContent = readLog().slice(-80).map((e) => `${e.t.slice(11, 19)} [${e.tipo}] ${e.detalle}`).join('\n');
  $('log').scrollTop = 1e9;
}

function fail(where: string, e: unknown) {
  if (e instanceof NeedsReconnect) log('aviso', `${where}: hace falta reconectar (clic en cualquier acción)`);
  else log('error', `${where}: ${String(e)}`);
  void renderEstado();
}

async function processQueue(token: string) {
  if (uploading) return;
  uploading = true;
  try {
    for (const item of await pending()) {
      const t0 = Date.now();
      const link = await uploadItem(token, item);
      log('subida', `${item.ruta.join('/')} (${item.archivos.length} archivos) en ${Date.now() - t0} ms → ${link}`);
      const r = document.createElement('div');
      const a = document.createElement('a');
      a.href = link ?? '#';
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = `Abrir carpeta en Drive: ${item.ruta.join(' / ')}`;
      r.append(a);
      $('resultado').append(r);
      await renderEstado();
    }
  } finally {
    uploading = false;
  }
}

function boot() {
  const cid = clientId();
  ($('client-id') as HTMLInputElement).value = cid;
  if (cid && window.google?.accounts?.oauth2) initAuth(cid);
  const left = tokenMinutesLeft();
  log('app', `abierta. cuenta=${getEmail() ?? 'ninguna'} token=${left === null ? 'ninguno' : left + ' min'} online=${navigator.onLine}`);
  renderPerfiles();
  renderLog();
  void renderEstado();
  const t = getValidToken();
  if (t && navigator.onLine) {
    pullProfiles(t.accessToken).then(renderPerfiles).catch((e) => fail('perfiles al abrir', e));
    processQueue(t.accessToken).catch((e) => fail('cola al abrir', e));
  }
}

// --- Eventos ---
$('btn-guardar-cid').addEventListener('click', () => {
  const v = ($('client-id') as HTMLInputElement).value.trim();
  localStorage.setItem(CID_KEY, v);
  initAuth(v);
  log('app', 'Client ID guardado');
});

$('btn-conectar').addEventListener('click', () => {
  requestToken('', 'conectar')
    .then(async (t) => {
      const me = await whoAmI(t.accessToken);
      setEmail(me.emailAddress);
      log('cuenta', `conectada ${me.emailAddress}`);
      await pullProfiles(t.accessToken);
      renderPerfiles();
      await processQueue(t.accessToken);
    })
    .catch((e) => fail('conectar', e));
});

$('btn-olvidar').addEventListener('click', () => {
  forgetAccount();
  log('cuenta', 'desconectada en este PC');
});

$('btn-agregar-perfil').addEventListener('click', () => {
  const input = $('nuevo-perfil') as HTMLInputElement;
  const nombre = input.value.trim();
  if (!nombre) return;
  const tokenP = getEmail() && navigator.onLine ? ensureToken('agregar perfil') : null; // primero, por el gesto
  addLocalProfile(nombre);
  input.value = '';
  renderPerfiles();
  log('perfil', `creado local "${nombre}"`);
  tokenP?.then(pushProfiles).then(() => { renderPerfiles(); log('perfil', 'perfiles.json subido'); }).catch((e) => fail('subir perfiles', e));
});

$('btn-sync-perfiles').addEventListener('click', () => {
  ensureToken('sincronizar perfiles')
    .then(pushProfiles)
    .then((doc) => { renderPerfiles(); log('perfil', `sincronizados: ${doc.perfiles.map((p) => p.nombre).join(', ')}`); })
    .catch((e) => fail('sincronizar perfiles', e));
});

$('btn-guardar').addEventListener('click', () => {
  const tokenP = getEmail() && navigator.onLine ? ensureToken('guardar consulta') : null; // primero, por el gesto
  const perfil = localProfiles().perfiles.find((p) => p.id === perfilSel);
  if (!perfil) { log('aviso', 'elige un perfil primero'); return; }
  const paciente = ($('paciente') as HTMLInputElement).value.trim() || 'Sin nombre';
  const run = ($('run') as HTMLInputElement).value.trim() || 'sin-run';
  const notas = ($('notas') as HTMLInputElement).value;
  const foto = ($('foto') as HTMLInputElement).files?.[0];
  const fecha = new Date();
  const archivos = [
    { name: 'informe.pdf', mimeType: 'application/pdf', blob: makeTextPdf([`Informe - ${paciente} (${run})`, `Médico: ${perfil.nombre}`, `Fecha: ${fecha.toLocaleString('es-CL')}`, '', notas]) },
    { name: 'consulta.json', mimeType: 'application/json', blob: new Blob([JSON.stringify({ paciente, run, perfil: perfil.id, fecha: fecha.toISOString(), notas }, null, 2)], { type: 'application/json' }) },
    ...(foto ? [{ name: `foto-1.${foto.name.split('.').pop() || 'jpg'}`, mimeType: foto.type || 'image/jpeg', blob: foto as Blob }] : []),
  ];
  enqueue({ ruta: consultaPath(perfil.nombre, fecha, paciente, run), archivos })
    .then(async (item) => {
      log('local', `consulta guardada en el equipo (${item.archivos.length} archivos)`);
      await renderEstado();
      if (!tokenP) { log('aviso', 'queda en cola: sin conexión o sin cuenta'); return; }
      await processQueue(await tokenP);
    })
    .catch((e) => fail('guardar consulta', e));
});

$('btn-subir').addEventListener('click', () => {
  ensureToken('subir pendientes').then(processQueue).catch((e) => fail('subir pendientes', e));
});

$('btn-expirar').addEventListener('click', () => invalidateToken('simulado por el usuario'));
$('btn-renovar').addEventListener('click', () => { requestToken('', 'renovar manual').catch((e) => fail('renovar', e)); });
$('btn-renovar-none').addEventListener('click', () => { requestToken('none', 'renovar prompt none').catch((e) => fail('renovar none', e)); });
$('btn-sin-gesto').addEventListener('click', () => {
  log('experimento', 'pediré token en 3 s, fuera del clic');
  setTimeout(() => { requestToken('', 'sin gesto').catch((e) => fail('sin gesto', e)); }, 3000);
});

$('btn-copiar-log').addEventListener('click', () => {
  navigator.clipboard.writeText(logAsText()).then(() => log('app', 'registro copiado'));
});
$('btn-borrar-log').addEventListener('click', clearLog);

window.addEventListener('online', () => {
  log('red', 'volvió la conexión');
  const t = getValidToken();
  if (t) processQueue(t.accessToken).catch((e) => fail('cola al volver la red', e));
  else if (getEmail()) log('aviso', 'token vencido: la cola espera al próximo clic');
  void renderEstado();
});
window.addEventListener('offline', () => { log('red', 'sin conexión'); void renderEstado(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { log('app', `vuelve a primer plano, token=${tokenMinutesLeft()} min`); void renderEstado(); }
});
onLog(renderLog);
onAuthChange(() => void renderEstado());
setInterval(() => void renderEstado(), 30_000);

// Espera a que cargue la librería de Google (script async).
const waitGis = setInterval(() => {
  if (window.google?.accounts?.oauth2) { clearInterval(waitGis); boot(); }
}, 100);
setTimeout(() => {
  if (!window.google?.accounts?.oauth2) { clearInterval(waitGis); log('error', 'no cargó accounts.google.com/gsi/client'); boot(); }
}, 8000);
