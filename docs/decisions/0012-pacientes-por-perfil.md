# 0012. Cada perfil tiene sus propios pacientes

- **Estado:** Aceptada
- **Fecha:** 2026-12-20
- **Decide:** JuanDi
- **Reemplaza en parte:** [0002](0002-identidad-y-perfiles.md) ("todos ven todo")

## Contexto
Probando la app con una cuenta Google y tres perfiles, los pacientes de los tres aparecían juntos.
Cada médico atiende a sus propios pacientes y quiere ver solo los suyos (issue #55).

## Decisión
- Cada paciente pertenece a un perfil (`profileId`). La lista y la búsqueda muestran solo los del perfil activo.
- El RUN es único **dentro de cada perfil**: la misma persona puede ser paciente de los dos médicos, con
  una ficha en cada perfil.
- Los perfiles siguen **sin PIN**: la separación es orden, no seguridad. Cualquiera que use el PC puede
  cambiar de perfil.
- Pacientes de antes (sin perfil): se asignan al perfil de su consulta más reciente; si no tienen
  consultas, al primer perfil creado. No se borra nada y la regla da lo mismo en todos los PCs.

## Consecuencias
- IndexedDB pasa a la versión 3: índice único `[profileId+runBody]` en vez de `runBody`.
- `paciente-<id>.json` en Drive lleva el `profileId`; los PCs con la versión anterior siguen funcionando
  y sus pacientes sin perfil se asignan al llegar.
- No hay forma de mover un paciente a otro perfil desde la app (si hace falta, issue aparte).
