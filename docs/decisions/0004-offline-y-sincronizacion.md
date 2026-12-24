# 0004. Offline sin bloqueo y cola de sincronización

- **Estado:** Aceptada. Cómo se trae y qué archivos se usan: reemplazado por [0016](0016-sincronizar-comparando-la-lista.md)
- **Fecha:** 2026-12-16
- **Decide:** JuanDi

## Contexto
La consulta no puede detenerse porque se cayó internet, y nunca se puede perder una foto o un informe.

## Decisión
- Toda escritura va **primero a local** (IndexedDB) y entra a una **cola de sincronización**.
- Al volver la red, la cola se sube sola al proveedor conectado.
- La UI muestra siempre el estado: en línea / sin conexión / pendientes por subir / sin nube vinculada.
- Correos y subidas pendientes quedan en "bandeja de salida" visible.
- La cola sube **primero lo del día** (fotos, consultas, correos). Una importación va al final, cuatro informes a
  la vez, y se deja a medias si aparece algo más urgente; no frena el cierre de la app (#133, 2026-12-24).
- Service worker para que la app abra sin red.

## Consecuencias
- Traer lo hecho en otros PCs (#8): en cada pasada se bajan los `paciente-*.json` y `consulta.json`
  modificados desde la última vez y se guardan en el equipo sin volver a la bandeja de salida.
- **Conflictos (decidido por JuanDi, 2026-12-20):** si la misma consulta (o paciente) cambió en los dos
  lados, gana la versión con `updatedAt` más nuevo y la otra se guarda como copia en Drive
  (`consulta (copia de … equipo AAAA-MM-DD HH.MM).json`), con aviso en la app. Nada se pierde.
- Un mismo RUN registrado en dos PCs con distinto id: se deja el del equipo y se avisa.
- Nunca se borra local sin confirmar copia en la nube.
- **Única excepción, pedida por JuanDi (2026-12-21, #82):** al apretar "Terminar consulta" se borran las
  fotos que el médico no eligió para el informe. Es un acto explícito y con confirmación. Se borran en el
  equipo, sus archivos van a la **papelera** de Drive (recuperables unos días) y los otros PCs las borran al
  traer la consulta terminada. Una consulta terminada (`finishedAt`) le gana a una sin terminar en un
  conflicto y ya no se edita.

## Alternativas descartadas
- Modo "solo en línea": inaceptable en consulta.
