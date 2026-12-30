// Ruta visible en Drive: SisMed/<perfil>/<AAAA-MM>/<paciente RUN>/
export function sanitize(s: string): string {
  return s.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}

export function consultaPath(perfil: string, fecha: Date, paciente: string, run: string): string[] {
  const mes = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
  return ['SisMed', sanitize(perfil), mes, sanitize(`${paciente} ${run}`)];
}
