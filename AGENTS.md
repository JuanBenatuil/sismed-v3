# AGENTS.md — guía para cualquier IA (y humano) que trabaje en SisMed v3

Este archivo es la puerta de entrada. Lo leen Claude, Gemini/Antigravity, Copilot, Codex o quien sea.
`CLAUDE.md` solo lo importa. Si cambias una convención, cámbiala **aquí**.

## 1. Qué es esto (30 segundos)

SisMed es una app para que médicos otorrinos (hoy, dos) registren pacientes,
capturen fotos del endoscopio/cámara, escriban el informe y lo envíen al paciente en PDF.
v3 es una **PWA local-first**: funciona sin internet, guarda todo en el equipo y lo respalda en el
Google Drive (u OneDrive) de la cuenta conectada. **No hay backend ni login propio.**

**Estado (2026-12-22):** la app está terminada y en mantenimiento. Solo se corrigen errores; no propongas
funciones nuevas salvo que JuanDi las pida. El "Después del MVP" de `docs/VISION.md` no está en curso.

- Visión completa: [`docs/VISION.md`](docs/VISION.md)
- Guía de diseño (cómo se ve la app): [`docs/DISENO.md`](docs/DISENO.md)
- Decisiones de arquitectura (ADRs): [`docs/decisions/`](docs/decisions/README.md)
- Historia y repos anteriores: [`docs/LEGADO.md`](docs/LEGADO.md)

## 2. Dónde está el estado actual (fuente de verdad)

**No hay ROADMAP.md.** El estado vive en GitHub y siempre está fresco:

| Pregunta | Dónde mirar |
|---|---|
| ¿Qué etapas tiene el proyecto y cuánto falta? | Milestones: `gh api repos/JuanBenatuil/sismed-v3/milestones` |
| ¿Qué hay pendiente / en qué se trabaja? | Issues abiertos: `gh api "repos/JuanBenatuil/sismed-v3/issues?state=open&per_page=100"` |
| ¿Qué falta decidir? | Issues con etiqueta `necesita-decisión` |
| ¿Por qué se hizo así? | `docs/decisions/` (ADRs) y la discusión del issue/PR |
| ¿Cómo se diseñó una feature? | `docs/superpowers/specs/` y `docs/superpowers/plans/` |

**Antes de empezar cualquier tarea:** lee este archivo, `docs/VISION.md`, los ADRs que toquen el
tema y el issue de la tarea (con sus comentarios). Si no existe issue, créalo primero.

## 3. Flujo de trabajo

**Cambio chico** (bug, texto, ajuste, aunque toque varios archivos):
issue → rama `tipo/numero-descripcion` (ej. `fix/12-run-invalido`) → commits → PR que diga `Closes #12`.

**Función nueva o cambio grande de diseño:**
1. Brainstorming (skill `superpowers:brainstorming` si la tienes) → spec en `docs/superpowers/specs/AAAA-MM-DD-tema.md`.
2. Plan de implementación → `docs/superpowers/plans/AAAA-MM-DD-tema.md`.
3. Implementar con tests (TDD cuando se pueda).
4. Revisar contra la spec → PR que enlace issue, spec y plan.

**Una decisión de arquitectura** (librería, formato de datos, proveedor, estructura): ADR nuevo en
`docs/decisions/` usando la plantilla. Si la decisión no la ha tomado JuanDi, el ADR queda `Propuesta`
y el issue lleva `necesita-decisión`. Nunca la des por tomada.

No usamos Spec Kit ni BMAD (demasiado pesados). OpenSpec puede evaluarse para la unificación con CaptureMed.

## 4. Mantener todo sincronizado (obligatorio al cerrar cada tarea)

Ningún hilo de trabajo se pierde si cada tarea deja su rastro. Antes de dar algo por terminado:

- [ ] El issue tiene un comentario con qué se hizo, qué quedó pendiente y enlaces (PR, spec).
- [ ] Lo pendiente que apareció está en **issues nuevos** (no en un TODO perdido ni en el chat).
- [ ] Si se tomó una decisión → ADR creado o actualizado.
- [ ] Si cambió la visión o el alcance → `docs/VISION.md` actualizado.
- [ ] Si cambió una convención, comando o estructura → este `AGENTS.md` actualizado.
- [ ] Si tocó la interfaz → cumple el checklist de [`docs/DISENO.md`](docs/DISENO.md) §5, y si cambió el look, la guía quedó actualizada.
- [ ] El issue está en el milestone correcto y con etiquetas correctas.

El template de PR repite esta lista. Si trabajas fuera de un PR (ej. investigación), deja igual el comentario en el issue.

## 5. Reglas que no tienen excepción

1. **Datos de pacientes jamás van al repo**: ni fotos, ni PDFs, ni RUNs reales, ni exports. Usa datos ficticios en tests y fixtures (RUNs de prueba válidos generados).
2. **Nada de secretos en el repo, que es PÚBLICO** (client IDs públicos de OAuth sí pueden ir; client secrets y tokens no).
3. **Offline nunca bloquea**: ninguna pantalla puede depender de tener red. Si algo requiere nube, se encola y se avisa.
4. **La app nunca pierde datos**: escribir primero en local, después sincronizar. Nada de borrar local sin confirmar copia en la nube.
5. **No hay backend propio.** Si una solución lo necesita, se discute en un issue `necesita-decisión` antes.
6. **IA dentro de la app es post-MVP** (milestone "IA (post-MVP)"). No adelantarla.
7. Tests verdes antes de abrir PR (`npm test`, y `npm run lint`).
8. **La interfaz es a prueba de balas**: todo campo con largo máximo (`maxLength` + validación) y todo texto variable truncado con "…" donde pueda desbordar ([`docs/DISENO.md`](docs/DISENO.md) §6).
9. **Sin look de IA**: nada de píldoras con punto de color, avatares de iniciales en listas, números en círculos, etiquetas sobre el título, Inter, degradados ni un radio grande para todo. Antes de cualquier cambio de interfaz, revisa la lista de [`docs/DISENO.md`](docs/DISENO.md) §8.
10. **Cabe en la pantalla**: toda pantalla de trabajo se ve completa sin scroll en notebooks y monitores comunes y crece en proporción en pantallas grandes; las listas largas se desplazan dentro de su panel. Scroll de página solo si es estrictamente necesario ([`docs/DISENO.md`](docs/DISENO.md) §9).

## 6. Arquitectura en una mirada (ver ADRs)

- PWA: Vite + TypeScript + React (ADR 0001).
- Hexagonal: el dominio no conoce Drive ni IndexedDB. Habla con puertos (`StoragePort`, `MailPort`, …) que tienen adaptadores (`LocalAdapter` IndexedDB/Dexie, `GoogleDriveAdapter`, `OneDriveAdapter`) (ADR 0003).
- Identidad = cuenta Google o Microsoft conectada; perfiles de médico sin PIN, guardados en la nube (ADR 0002).
- Offline-first con cola de sincronización (ADR 0004). Entre PCs se compara la lista completa de abiertas, que viven ocultas en Drive; que algo falte en la nube nunca borra nada local (ADR 0016). Descartar manda a una papelera de 30 días (ADR 0020).
- PDF se genera en el cliente; correo sale por la cuenta del médico (ADR 0005).
- Diseño visual "Navy" (ADR 0009): **toda UI sigue [`docs/DISENO.md`](docs/DISENO.md)** (tokens, layout, componentes y checklist de limpieza).

Estructura de carpetas (la app vive en la raíz del repo):

```
src/
  domain/        entidades y reglas (Paciente, Consulta, Informe, Perfil, RUN) — sin dependencias externas
  application/   casos de uso (crearConsulta, generarInforme, sincronizar…)
  ports/         interfaces (StoragePort, MailPort, CameraPort…)
  adapters/      implementaciones (local/ Dexie, memory/ para tests, google/ GIS + Drive, onedrive/, camera/, pdf/ pdf.js)
                 todo adaptador de StoragePort pasa src/test/storageContract.ts;
                 toda bandeja de salida (SyncStatePort) pasa src/test/syncStateContract.ts
  ui/            componentes, pantallas React y theme/ (tokens.css = tokens de docs/DISENO.md)
  subir/         página mínima del celular (subir.html) para subir videos por QR (ADR 0006)
  demo/          modo de prueba (`npm run demo`), solo datos inventados
  test/          setup de Vitest, helpers y fixtures/ (solo datos ficticios; `fakeRuns()` genera RUNs válidos)
public/          íconos y recursos de la app (única carpeta con imágenes permitida fuera de fixtures)
docs/capturas/   capturas del README, sacadas solo del modo de prueba (datos inventados)
scripts/         guardia-datos.sh y utilidades
```

## 7. Comandos

Node 22+. Desde la raíz:

| Comando | Qué hace |
|---|---|
| `npm install` | Instala dependencias |
| `npm run dev` | App en desarrollo en http://localhost:5174 (5173 lo usa la v2) |
| `npm run demo` | Modo de prueba en http://localhost:5180: pacientes inventados, correo simulado y sin Google. No entra en la publicación (`demo.html`, `src/demo/`) |
| `npm test` | Tests (Vitest + Testing Library) |
| `npm run lint` | oxlint + Prettier (chequeo) |
| `npm run format` | Formatea con Prettier |
| `npm run build` | Typecheck + build de producción con service worker (PWA) en `dist/` |
| `npm run preview` | Sirve `dist/` en http://localhost:5174 |
| `npm run guardia` | Falla si hay imágenes/PDF/bases de datos fuera de `public/`, `src/test/fixtures/` o `docs/capturas/` (ahí solo PNG) |

CI (`.github/workflows/ci.yml`) corre lint, tests, build, la guardia de datos y gitleaks en cada PR.
Cada cambio a `main` se publica solo en https://juanbenatuil.github.io/sismed-v3/ (`.github/workflows/pages.yml`, ADR 0011),
salvo los que solo tocan documentación, capturas, `.github/` o la guardia de datos.

## 8. Idioma y estilo

- Issues, docs, commits y UI en **español**. Código (nombres de variables, funciones) en inglés o español, pero consistente por módulo; preferir inglés para código.
- Commits cortos en imperativo: `Agrega validación de RUN (#7)`.
- Cambios mínimos que resuelvan el issue; nada de sobreingeniería.

## 9. Quiénes

- **JuanDi** (`JuanBenatuil`) y su hermano **Roberto** (`rbenatuilv`) mantienen el proyecto con ayuda de IA.
- Usuarios: médicos otorrinos que usan Windows (Mac deseable), 15–20 pacientes al día.
- Las decisiones de producto las toma JuanDi.
