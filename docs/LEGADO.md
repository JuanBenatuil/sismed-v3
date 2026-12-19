# Versiones anteriores (solo referencia)

No se copia código de aquí sin revisarlo: tenían problemas de seguridad conocidos.

| Repo | Qué es | Útil para |
|---|---|---|
| `rbenatuilv/SisMed` | v1 (ago 2024): Electron todo-en-uno con SQLite/Sequelize. Trabajo en ramas `develop` y `make-med-capture`. | Flujo de captura y modelo de datos original. |
| `JuanBenatuil/SisMed-frontend` | v2 (feb–may 2025): Electron + React 18 + Redux Toolkit + TipTap contra una API REST en Render (código del backend no ubicado). Rama más completa: `informs-page` (prototipo PDF con Puppeteer). | Pantallas, editor de informes (TipTap), validación de RUN. |
| `rbenatuilv/CaptureMed` | Capturador simple, terminado y en uso por los médicos (Electron + Vite). Solo local por ahora. | Mejoras de captura que hay que traer a v3 (milestone de unificación). |

Problemas conocidos de v2 que v3 no debe repetir: IPC sin validar rutas (lectura/borrado arbitrario),
XSS por `dangerouslySetInnerHTML` en el informe, datos offline en `__dirname`, `API_URL` vía dotenv que no
llega al build, refresh token sin usar, 0 tests, Electron 31 sin soporte, 94 vulnerabilidades de npm.
