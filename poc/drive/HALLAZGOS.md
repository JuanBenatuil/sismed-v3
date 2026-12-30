# Hallazgos de la PoC Google Drive (issue #4) — 2026-12-19

Probado por JuanDi y Claude en el PC de JuanDi (Windows, Chrome), app en `http://localhost:5174`,
cuenta Gmail personal, proyecto Google Cloud `sismed-518215` en modo **Prueba**. Solo datos ficticios.

## Qué funcionó

| Prueba | Resultado |
|---|---|
| Conectar con Google (GIS, sin backend) | ✅ Primera vez: popup con consentimiento (~15 s con interacción). |
| Scopes `drive.file` + `drive.appdata` | ✅ Bastan para todo lo probado. |
| Carpetas visibles `SisMed/<perfil>/<AAAA-MM>/<paciente RUN>/` | ✅ Se crean solas; `informe.pdf`, `consulta.json` y foto JPG subidos y visibles en Drive web. |
| `perfiles.json` en `appDataFolder` | ✅ Existe y **no** aparece en Drive (solo lo ve la app). |
| Perfiles en "otro PC" | ✅ Simulado borrando los datos locales: al abrir, los 2 perfiles vuelven desde Drive. |
| Guardar local primero y subir después | ✅ La consulta queda en IndexedDB y se sube; reanuda archivos ya subidos. |
| Tiempos de subida | 5–11 s por consulta (2–3 archivos chicos, incluye buscar/crear 4 carpetas). Optimizable. |

## Renovación del token (el punto clave)

- El token dura **3599 s (1 h)** y no hay refresh token.
- **Renovar dentro de un clic** (`prompt: ''` + `login_hint`): ✅ **0,9–1,1 s**, la ventanita de Google se abre y se cierra sola, sin pedir nada. Probado en "Agregar perfil", "Guardar consulta" y "Renovar".
- `prompt: 'none'`: ✅ igual (1,1 s). No aporta nada sobre `''`.
- **Sin clic** (8 s después, sin gesto del usuario): ❌ `popup_failed_to_open` en 7 ms. El navegador bloquea el popup.
- Matiz: Chrome da ~5 s de "gesto vigente" tras un clic; una renovación 3 s después del clic todavía funcionó.

**Conclusión:** sin backend no hay renovación en segundo plano. Sí hay renovación "invisible en la práctica"
si se pide al inicio de cada acción del médico (Guardar, Subir, Sincronizar): un parpadeo de ~1 s.
Si el token venció y no hay clic (p. ej., la red vuelve sola), la cola **espera al próximo clic**.

## Google Cloud / verificación

- Con Gmail personal **no existe la opción "Interno"**: queda "Externo" en modo Prueba. Hay que agregar cada cuenta como
  *usuario de prueba* (ser dueño del proyecto no basta: sin eso da `Error 403: access_denied`). Máx. 100 usuarios.
- `drive.file` y `drive.appdata` son **no sensibles**: publicar la app solo pide verificación de marca.
- `gmail.send` (para enviar el informe por correo) es **sensible**: con app Externa publicada exige verificación de Google.
  Con una app **Interna** en el Workspace de los médicos no hace falta. No se probó en esta PoC.
- Sin facturación ni costo.

## No probado aún (queda en issues)

- Sin internet real → volver la red → subida (la lógica existe; falta probar con el wifi apagado).
- Reabrir al día siguiente y primer Guardar; cerrar sesión de Google en el navegador y Guardar.
- Segundo PC físico y vista desde la app Drive del celular.
- Cuenta del Workspace de los médicos (app Interna).
