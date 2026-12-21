# Sincronía por lista completa (#95)

**Pedido (JuanDi, 2026-12-21):** los dos PCs deben mostrar siempre las mismas consultas. Lo abierto se
guarda oculto en Drive y, al terminar, se borra lo temporal y quedan el PDF, las fotos elegidas y el video.
Propuesta conversada y aprobada antes de construir. Decisión: [ADR 0016](../../decisions/0016-sincronizar-comparando-la-lista.md).

## Una pasada
1. **Traer** (`application/pull.ts`): terminadas → abiertas (lista completa) → archivos antiguos → revisar
   cada abierta de este PC → pacientes.
2. **Subir** (`application/backup.ts`): pacientes → abiertas → fotos → PDF y correo → terminadas → descartes.

La unión de versiones es una función pura: `domain/mergeConsultation.ts`. Nombres y formato de los archivos
ocultos: `application/cloudRecords.ts`.

## Reglas que cuidan los datos
- Antes de reemplazar una ficha se mira que nadie la haya cambiado desde la última lectura; si cambió, se
  trae y se une primero.
- Una foto que la nube lista y aún no baja se conserva en la ficha al volver a subirla.
- Al terminar se anotan las fotos no elegidas (`droppedPhotoIds`). Los otros PCs borran solo esas; una foto
  que el que terminó nunca vio queda guardada, fuera del informe.
- Una carpeta visible en la papelera no se reutiliza.
- Guardar en una consulta descartada no la revive, y la pantalla lo avisa.

## Fallas que corrige (cada una con su prueba en `application/sync.test.ts`)
Descarte que un PC se saltó · reloj corrido · autoguardado que revive una descartada · mismo RUN en los dos
PCs · foto que nunca subió · carpeta en la papelera.

## Fuera
- Editar la misma consulta a la vez en los dos PCs, letra por letra.
- Reescribir las terminadas antiguas al formato nuevo.
