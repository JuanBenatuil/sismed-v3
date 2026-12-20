# Perfiles, conectar Google y respaldo en Drive (#9, #6, #7)

Fecha: 2026-12-19 · ADRs: 0002, 0003, 0004 · Base técnica: PoC `poc/drive` (#4, `HALLAZGOS.md`).

## Objetivo

Que cada médico tenga su perfil (con su membrete), que la cuenta Google se conecte una vez por PC y que
todo lo que se guarda en el equipo se respalde solo en el Drive de esa cuenta, sin bloquear nunca la
consulta. Traer al equipo lo hecho en otro PC queda para #8 (necesita decisión).

## Perfiles (#9)

- `Profile { id, name, letterhead, createdAt, updatedAt }` en `src/domain/profile.ts`, nombre de 40 caracteres máx.
- Se guardan en el equipo (`localStorage`) y, con cuenta conectada, en `perfiles.json` del `appDataFolder`
  (oculto). Al sincronizar se unen por `id` y gana el `updatedAt` más nuevo: nunca se pierde un perfil.
- El perfil activo se recuerda por PC. Sin perfil activo se muestra "¿Quién atiende?": lista de perfiles
  (texto, sin avatares) y "Agregar perfil". En el menú lateral, nombre del perfil y "Cambiar".
- El membrete pasa a ser del perfil (Ajustes edita el del perfil activo). Si había membrete guardado en el
  equipo, se usa para crear el primer perfil.
- Cada consulta nueva guarda `profileId`.

## Conectar Google

- Google Identity Services, modelo de token (sin backend), scopes `drive.file` y `drive.appdata`.
- Client ID público en `VITE_GOOGLE_CLIENT_ID` (por defecto el del proyecto `sismed-518215`).
- El script de Google se carga solo al conectar o al renovar: sin red la app abre igual.
- El token dura 1 h y no hay refresh token. Se renueva en un clic del médico (popup de ~1 s que se cierra
  solo) cuando hay algo por subir y el token venció. Sin clic, la cola espera.
- Ajustes › "Cuenta y respaldo": conectar, ver la cuenta, "Subir ahora", desconectar (no borra nada local).

## Respaldo (#6, #7)

- `SyncingStorage` envuelve el `StoragePort` local: cada escritura queda en la **bandeja de salida**
  (`outbox`, IndexedDB propia `sismed-sync`). Se agrupa por elemento (`consultation:<id>`), así diez
  cambios al informe son una sola subida.
- `runBackup` sube en orden. Estructura visible en Drive:
  `SisMed/<Perfil>/<Paciente RUN>/<AAAA-MM-DD Tipo>/` con `consulta.json`, las fotos y `informe.pdf`.
  Los datos del paciente van en `pacientes/<id>.json` dentro de `appDataFolder` (para restaurar en #8/#20).
- Ids de carpetas y archivos de Drive se recuerdan, para reemplazar (no duplicar) al volver a subir.
- Errores: sin token → espera un clic; otro error → se reintenta en la próxima pasada, sin frenar las demás.
- Nunca se borra nada local (ADR 0004).
- Indicador al pie del menú: "Guardado solo en este equipo · Conectar", "Sin internet · N por subir",
  "Subiendo…", "N por subir · Subir ahora", "No se pudo subir · Reintentar", "Copia en Drive al día".

## Fuera de alcance

Traer cambios de otro PC y conflictos (#8), correo (#15, siguiente PR), plantillas por médico (#35),
cliente OAuth de producción (#26).

## Pruebas

Contrato de `CloudPort` con Drive simulado en memoria; cola y respaldo con `MemoryStorage`; unión de
perfiles; UI de elegir/crear perfil. La conexión real se prueba a mano en localhost:5175 (#25).
