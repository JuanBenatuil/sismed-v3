# Spec: pacientes y almacenamiento local (issues #5 y #10)

**Objetivo:** el médico busca un paciente por RUN o nombre, registra uno nuevo con RUN validado, ve y
edita su ficha, todo guardado en el equipo (IndexedDB) y sin depender de internet.

## Alcance
- Dominio: `Patient` y `Consultation` (un registro por consulta), IDs generados en el cliente con
  `crypto.randomUUID()` para que dos PCs nunca choquen. Edad calculada desde la fecha de nacimiento.
- `StoragePort` (ADR 0003) con pacientes y consultas. Dos adaptadores: `DexieStorage` (IndexedDB, el
  real) y `MemoryStorage` (tests y UI). Ambos pasan la **misma batería de tests de contrato**.
- Casos de uso: registrar paciente (RUN válido y no repetido, nombre obligatorio, correo con formato
  válido si viene), actualizar datos, buscar (RUN con o sin puntos/guion; nombre sin importar tildes ni
  mayúsculas), listar recientes.
- UI según `docs/DISENO.md`: lista con buscador y "Paciente nuevo", formulario (crear y editar), ficha con
  datos y "Consultas anteriores" (vacía hasta el bloque de consulta).
- `navigator.storage.persist()` al iniciar para que el navegador no borre los datos por falta de espacio.

## Fuera de alcance (issues propios)
- Imágenes e informe (#11, #12, #13), cola de sincronización y Drive (#6, #7), perfiles (#9).
- Los pacientes por ahora no se asocian a un perfil; se agrega con #9.

## Criterios de aceptación
- Un RUN con dígito verificador incorrecto no se puede guardar y el formulario dice cuál debería ser.
- No se pueden crear dos pacientes con el mismo RUN: se ofrece abrir la ficha existente.
- Buscar "12345678", "12.345.678-5" o "jose" encuentra a "José …" / ese RUN.
- Recargar la página conserva los pacientes. Sin internet todo funciona igual.
