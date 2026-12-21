# Inicio con Nueva consulta (#85)

Pedido y aprobado por JuanDi el 2026-12-21 (capturas de la propuesta en la carpeta del proyecto,
`inicio-nueva-consulta/`).

## Por qué

La app partía de buscar al paciente, pero casi siempre el paciente es nuevo. El ítem "Consulta" del
menú no se entendía y, en el Inicio, hacer clic en un paciente abría una consulta en vez de su ficha.
Faltaba poder empezar otra consulta teniendo una abierta y descartar la abierta.

## Qué se hizo

- **Inicio**: botón grande "Nueva consulta" (atajo N), lista "Sin terminar" (todas las fechas) con
  Seguir / Descartar, y "Terminadas hoy". Sin buscador de pacientes.
- **Menú**: Inicio, Pacientes, Ajustes. En Pacientes el clic abre siempre la ficha.
- **Datos del paciente** (`NuevaConsultaScreen`): RUN primero. `lookupRun` dice si es vacío, inválido,
  nuevo o de un paciente que ya vino (con su última consulta y la sin terminar, si hay).
  `saveAndStartConsultation` registra o actualiza al paciente y **siempre** crea una consulta nueva
  (`startConsultation`); la otra queda en "Sin terminar". Desde la ficha se entra con el RUN puesto.
- **Sin terminar** = `!isFinished(c)` y no importada (`StoragePort.listOpenConsultations`). Las enviadas
  sin "Terminar consulta" (#82) también aparecen, para poder terminarlas.
- **Descartar** (`discardConsultation`, solo sin terminar, con confirmación): `StoragePort.deleteConsultation`
  borra consulta, fotos y PDF en el equipo; el paciente queda.

## Descartar y la nube (ADR 0004)

`SyncingStorage.deleteConsultation` saca de la bandeja lo pendiente de esa consulta, encola un `trash`
por cada foto y un `discard`. Al subir, `discard`:

1. escribe `descartada-<id>.json` en la carpeta oculta de la app (aviso para los otros PCs);
2. manda a la papelera de Drive `consulta.json` y el PDF (30 días para recuperarlos);
3. manda la carpeta a la papelera solo si quedó vacía (otra consulta del mismo día y examen la comparte).

`runPull` lee primero los `descartada-*`: borra la consulta en ese PC, saca lo pendiente y la recuerda
(`discarded:<id>`) para que un `consulta.json` viejo no la traiga de vuelta.
