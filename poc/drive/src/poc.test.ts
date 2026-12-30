import { describe, expect, it } from 'vitest';
import { consultaPath, sanitize } from './paths';
import { makeTextPdf } from './pdf';
import { mergeProfiles, type PerfilesDoc } from './profiles';
import { escapeQ } from './drive';

describe('rutas en Drive', () => {
  it('arma SisMed/perfil/AAAA-MM/paciente RUN', () => {
    expect(consultaPath('Dr. Ejemplo', new Date(2026, 0, 5), 'Prueba Juan', '11.111.111-1')).toEqual([
      'SisMed', 'Dr. Ejemplo', '2026-01', 'Prueba Juan 11.111.111-1',
    ]);
  });
  it('limpia caracteres inválidos', () => {
    expect(sanitize('a/b:c*  d')).toBe('a-b-c- d');
  });
  it('escapa comillas en consultas de Drive', () => {
    expect(escapeQ("O'Higgins")).toBe("O\\'Higgins");
  });
});

describe('perfiles', () => {
  const a: PerfilesDoc = { version: 1, actualizado: '2026-01-01', perfiles: [{ id: '1', nombre: 'A', creado: '2026-01-01' }] };
  const b: PerfilesDoc = { version: 1, actualizado: '2026-01-02', perfiles: [{ id: '2', nombre: 'B', creado: '2026-01-02' }] };
  it('la mezcla de dos PCs no pierde perfiles', () => {
    const m = mergeProfiles(a, b);
    expect(m.perfiles.map((p) => p.nombre)).toEqual(['A', 'B']);
    expect(m.actualizado).toBe('2026-01-02');
  });
});

describe('pdf', () => {
  it('genera un PDF con xref coherente', async () => {
    const blob = makeTextPdf(['Hola (mundo)', 'Médico: ñandú']);
    const text = new TextDecoder('latin1').decode(await blob.arrayBuffer());
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    const xref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xref, xref + 4)).toBe('xref');
    const off = Number(text.match(/0000000000 65535 f \n(\d{10})/)![1]);
    expect(text.slice(off, off + 7)).toBe('1 0 obj');
  });
});
