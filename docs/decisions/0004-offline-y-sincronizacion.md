# 0004. Offline sin bloqueo y cola de sincronización

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Decide:** JuanDi

## Contexto
La consulta no puede detenerse porque se cayó internet, y nunca se puede perder una foto o un informe.

## Decisión
- Toda escritura va **primero a local** (IndexedDB) y entra a una **cola de sincronización**.
- Al volver la red, la cola se sube sola al proveedor conectado.
- La UI muestra siempre el estado: en línea / sin conexión / pendientes por subir / sin nube vinculada.
- Correos y subidas pendientes quedan en "bandeja de salida" visible.
- Service worker para que la app abra sin red.

## Consecuencias
- Traer lo hecho en otros PCs (#8): en cada pasada se bajan los `paciente-*.json` y `consulta.json`
  modificados desde la última vez y se guardan en el equipo sin volver a la bandeja de salida.
- **Conflictos (decidido por JuanDi, 2026-12-20):** si la misma consulta (o paciente) cambió en los dos
  lados, gana la versión con `updatedAt` más nuevo y la otra se guarda como copia en Drive
  (`consulta (copia de … equipo AAAA-MM-DD HH.MM).json`), con aviso en la app. Nada se pierde.
- Un mismo RUN registrado en dos PCs con distinto id: se deja el del equipo y se avisa.
- Nunca se borra local sin confirmar copia en la nube.

## Alternativas descartadas
- Modo "solo en línea": inaceptable en consulta.
