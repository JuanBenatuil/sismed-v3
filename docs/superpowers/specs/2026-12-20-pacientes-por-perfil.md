# Pacientes por perfil (#55)

Decisión y reglas en [ADR 0012](../../decisions/0012-pacientes-por-perfil.md). Cambio chico; plan en esta misma hoja.

## Diseño
- `Patient.profileId?` (opcional: los antiguos no lo tienen).
- `StoragePort.listPatients(profileId?)` y `findPatientByRun(runBody, profileId?)`: el RUN se busca dentro del perfil.
- Dexie v3: `patients: 'id, runBody, updatedAt, profileId, &[profileId+runBody]'`.
- `registerPatient(..., profileId)` y `searchPatients(store, q, profileId)`; `updatePatient` conserva el perfil.
- `assignPatientOwners(store, profiles)`: asigna los pacientes sin perfil (consulta más reciente → primer perfil;
  si el RUN choca, el siguiente perfil). Corre al abrir la app y cada vez que llegan datos de la nube.
- Pull: el aviso de "RUN repetido" mira solo dentro del mismo perfil.

## Pasos
1. Contrato de StoragePort + Memory + Dexie (con test de migración v2 → v3).
2. Casos de uso y asignación de antiguos (tests).
3. Pantallas: lista, búsqueda y registro con el perfil activo; test de App cambiando de perfil.
4. ADR 0012, ADR 0002 y VISION.md.
