# 0018. Descartar manda a una papelera de 30 días; nunca se borran fotos que nadie vio

- **Estado:** Aceptada
- **Fecha:** 2026-12-24
- **Decide:** JuanDi
- **Issue:** #127

## Contexto
Las fotos tomadas en consulta son lo más preciado: se toman una sola vez, con el paciente, y pueden esperar
semanas hasta que el médico las elige. Con el ADR 0016, descartar una consulta la borraba de todos los PCs sin
papelera. Si un PC tenía fotos sin subir (sin internet o con el permiso de Google vencido), en el otro la
consulta se veía vacía; al descartarla ahí, las fotos se borraban sin haber tenido nunca una copia.

## Decisión
1. **Descartar es un cambio más de la consulta** (`discardedAt`), no un borrado. Sigue en `abierta-<id>.json` con
   sus fotos, que se siguen subiendo, y se puede recuperar en Inicio → Papelera.
2. **Se anota qué fotos se vieron al descartar** (`discardedPhotoIds`). Si aparece otra, la consulta vuelve sola a
   "Sin terminar", con aviso.
3. **A los 30 días** se borra y queda la marca `descartada-<id>.json`. El plazo se mide con la hora de los
   archivos en Drive, además de la del PC, y solo si la nube tiene lo mismo que el equipo.
4. **La marca solo borra lo que aquí también estaba en la papelera.** Si no lo estaba y tiene fotos, estas pasan a
   una consulta nueva (`<id>-r`) en "Sin terminar", con aviso.
5. Descartar o recuperar se une aparte de lo escrito: editar en un PC no deshace el descarte del otro.
6. Al descartar, el correo y el PDF pendientes no salen, y el PDF ya subido va a la papelera de Drive.

## Consecuencias
- Las fotos descartadas ocupan espacio en Drive 30 días más.
- Un PC con la v33 o anterior no conoce la papelera: ve como abierta una consulta descartada en uno nuevo. Si es
  él quien descarta, en los PCs actualizados vuelve como copia si tiene fotos. Se resuelve al actualizar los dos.
- Sin cuenta de Google conectada la papelera no se vacía sola.

## Alternativas descartadas
- Papelera de Drive: la carpeta oculta de la app no la tiene.
- Que quien descarta espere a que todos los PCs suban lo suyo: no hay cómo saber qué tiene un PC apagado.
