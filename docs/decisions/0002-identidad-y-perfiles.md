# 0002. Sin login propio: la cuenta es Google/Microsoft; perfiles sin PIN

- **Estado:** Aceptada. La parte "todos ven todo" la reemplaza [0012](0012-pacientes-por-perfil.md): cada perfil ve solo sus pacientes.
- **Fecha:** 2026-12-19
- **Decide:** JuanDi

## Contexto
Los médicos comparten una misma cuenta profesional de Google Workspace. Un login propio
(usuario + contraseña) exige backend, lo que choca con $0 y sin servidores.

## Decisión
- La "cuenta" de la app **es** la cuenta Google conectada (más adelante también Microsoft). Se conecta una vez por PC.
- Dentro de la cuenta hay **perfiles tipo Netflix**, uno por médico, **sin PIN**: todos ven todo; el
  perfil solo ordena carpetas, plantillas y membrete.
- Los perfiles se guardan en la nube (`perfiles.json` en el Drive de la app) para verlos igual en varios PCs.
- Renovación del acceso con Google Identity Services usando la sesión del navegador, **al inicio de cada acción
  del médico** (Guardar, Subir, Sincronizar): `requestAccessToken({ prompt: '', login_hint })` abre una ventanita
  que se cierra sola en ~1 s. No hay renovación en segundo plano (el navegador bloquea el popup sin clic): si el
  token venció, la cola espera al próximo clic. Offline siempre funciona igual.

## Consecuencias
- Cero backend. La seguridad descansa en la cuenta Google del médico y en el PC.
- Sin refresh tokens de larga vida (necesitarían backend). Validado en la PoC (#4, `poc/drive/HALLAZGOS.md`):
  token de 1 h; renovar dentro de un clic tarda 0,9–1,1 s sin pedir nada; sin clic falla (`popup_failed_to_open`).
- La UI debe pedir el token **antes de cualquier `await`** en el manejador del clic.
- Producción: crear el cliente OAuth en el Workspace de los médicos como app **Interna** (sin usuarios de prueba ni
  verificación, y permite `gmail.send`). Con una cuenta Gmail personal la app queda Externa en modo Prueba.
- Sin cuenta conectada la app funciona en local con aviso "sin copia en la nube".

## Alternativas descartadas
- Login propio / worker gratuito: agrega servidor y mantenimiento.
- Sign in with Apple: no da almacenamiento web usable.
- PIN por perfil y servidor casero: complejidad sin beneficio para el caso real.
