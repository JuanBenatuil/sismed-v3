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
- Renovación del acceso silenciosa con Google Identity Services usando la sesión del navegador; a veces
  puede pedir un clic en "Reconectar". Offline siempre funciona igual.

## Consecuencias
- Cero backend. La seguridad descansa en la cuenta Google del médico y en el PC.
- Sin refresh tokens de larga vida (necesitarían backend); validar experiencia real en la PoC de Drive.
- Sin cuenta conectada la app funciona en local con aviso "sin copia en la nube".

## Alternativas descartadas
- Login propio / worker gratuito: agrega servidor y mantenimiento.
- Sign in with Apple: no da almacenamiento web usable.
- PIN por perfil y servidor casero: complejidad sin beneficio para el caso real.
