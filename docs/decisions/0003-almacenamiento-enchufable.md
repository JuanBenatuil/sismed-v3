# 0003. Almacenamiento enchufable (StoragePort) y arquitectura hexagonal

- **Estado:** Aceptada
- **Fecha:** 2026-12-19
- **Decide:** JuanDi

## Contexto
Hoy el destino es Google Drive, pero se quiere poder sumar OneDrive (u otros) sin reescribir la app.
Los archivos deben verse desde el celular en la app de Drive.

## Decisión
Arquitectura hexagonal (puertos y adaptadores):
- `src/domain` y `src/application` no conocen ningún proveedor.
- `StoragePort` define operaciones (guardar/leer consulta, imagen, informe, perfiles, listar cambios).
- Adaptadores: `LocalAdapter` (IndexedDB/Dexie, **siempre activo**), `GoogleDriveAdapter` (MVP),
  `OneDriveAdapter` (después).
- En Drive: scope mínimo `drive.file`; carpetas visibles por perfil para informes y fotos;
  configuración interna (y a futuro memoria de IA) en `appDataFolder` oculta.
- Formato: **un archivo JSON por consulta** (evita un índice compartido que se pisa entre PCs) y un
  índice local reconstruible.

## Consecuencias
- Agregar un proveedor = un adaptador nuevo + tests de contrato del puerto.
- Los tests del dominio corren sin red.
- Validado en la PoC (#4, `poc/drive/HALLAZGOS.md`): con solo `drive.file` + `drive.appdata` se crean y leen las
  carpetas `SisMed/<perfil>/<AAAA-MM>/<paciente RUN>/` con `informe.pdf`, `consulta.json` y fotos, visibles en Drive;
  `perfiles.json` en `appDataFolder` queda oculto y se recupera en otro equipo.
- La app solo ve lo que ella creó (`drive.file`): las carpetas se buscan por nombre + padre y se cachean sus ids.
- Subir una consulta tarda 5–11 s; el adaptador real debe cachear carpetas y subir archivos en paralelo.

## Alternativas descartadas
- Backend propio con base de datos (v2): costo y mantenimiento.
- Un `indice.json` compartido en Drive: conflictos entre equipos.
