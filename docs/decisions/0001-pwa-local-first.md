# 0001. PWA local-first con Vite + TypeScript + React

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Decide:** JuanDi

## Contexto
v1 (Electron + SQLite) y v2 (Electron + React + API en Render) quedaron a medias y con problemas de
seguridad y empaquetado. Requisitos: costo $0, sin servidores, Windows (Mac deseable), acceso desde el
celular, funcionar sin internet. El endoscopio/cámara USB el navegador lo ve como una cámara normal
(`getUserMedia`), así que no hace falta acceso nativo.

## Decisión
Aplicación web progresiva (PWA) instalable, **local-first**, con Vite + TypeScript + React.
Datos locales en IndexedDB (vía Dexie). Sin Electron ni Tauri.

## Consecuencias
- Un solo código para PC y celular; se instala desde el navegador y se actualiza sola.
- Hosting estático gratuito (ver issue de hosting: GitHub Pages en repo privado requiere plan pagado).
- Si algún día la captura USB requiere acceso nativo, se reevalúa Tauri con un ADR nuevo.

## Alternativas descartadas
- Electron (v1/v2): pesado, problemas de IPC y empaquetado, no sirve en celular.
- Tauri: solo si la captura lo exige; hoy no.
