# Plan: pacientes y almacenamiento local

Spec: [`../specs/2026-12-19-pacientes-y-almacenamiento-local.md`](../specs/2026-12-19-pacientes-y-almacenamiento-local.md)

1. `src/domain/patient.ts`, `consultation.ts`: tipos, normalización de nombre, edad. Tests.
2. `src/ports/StoragePort.ts`: interfaz.
3. `src/test/storageContract.ts`: batería de contrato. `src/adapters/memory/MemoryStorage.ts` y
   `src/adapters/local/DexieStorage.ts` (esquema v1: `patients` por `id`, índice único `runBody`;
   `consultations` por `id`, índice `patientId`). Tests con `fake-indexeddb`.
4. `src/application/patients.ts`: registrar, actualizar, buscar, listar. Tests con `MemoryStorage`.
5. UI: contexto de storage, lista + buscador, formulario, ficha; navegación en `App`. Tests de flujo.
6. AGENTS.md (estructura), comentarios en #5 y #10, PR, CI, merge, correr en el PC de JuanDi.
