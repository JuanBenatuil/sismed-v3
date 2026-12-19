# Plan: consulta, fotos e informe

1. Dominio: `Photo`, `CONSULTATION_LIMITS`, `reportPhotos`, `report` en `Consultation`, plantilla por defecto.
2. `StoragePort`: `addPhoto`, `updatePhoto`, `listPhotos`, `getPhotoImage` + casos en `storageContract`;
   `MemoryStorage` y `DexieStorage` (esquema v2, imagen en `photoImages`). Tests Dexie en entorno node (Blob).
3. Casos de uso `application/consultations.ts`: abrir o crear consulta, agregar/alternar/mover/rotular foto,
   guardar informe. Tests unitarios.
4. `adapters/camera/browserCamera.ts` (getUserMedia, recordar cámara, capturar cuadro, mensajes de error).
5. UI: `CameraPanel`, `ConsultaScreen` con pasos Fotos / Informe / PDF y envío (placeholder), ficha con lista de
   consultas y "Continuar consulta", menú Consulta vuelve a la última abierta. Tokens de cámara en DISENO.md.
6. Tests de UI (sin cámara + archivo, autoguardado, orden, rótulo, retomar) y prueba manual con cámara simulada
   de Chromium.
