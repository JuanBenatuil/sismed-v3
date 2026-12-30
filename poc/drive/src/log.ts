// Registro persistente de eventos: es el resultado principal de la PoC.
export type LogEntry = { t: string; tipo: string; detalle: string };

const KEY = 'poc-drive:log';
const MAX = 500;
const listeners = new Set<() => void>();

export function readLog(): LogEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as LogEntry[];
  } catch {
    return [];
  }
}

export function log(tipo: string, detalle: string): void {
  const entries = readLog();
  entries.push({ t: new Date().toISOString(), tipo, detalle });
  localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX)));
  console.info(`[${tipo}] ${detalle}`);
  listeners.forEach((fn) => fn());
}

export function clearLog(): void {
  localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn());
}

export function onLog(fn: () => void): void {
  listeners.add(fn);
}

export function logAsText(): string {
  return readLog()
    .map((e) => `${e.t}\t${e.tipo}\t${e.detalle}`)
    .join('\n');
}
