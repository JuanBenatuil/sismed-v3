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
- Hay que diseñar resolución de conflictos entre PCs (issue propio). Regla base: una consulta la edita
  un médico a la vez; ante conflicto, se conservan ambas versiones y se avisa.
- Nunca se borra local sin confirmar copia en la nube.

## Alternativas descartadas
- Modo "solo en línea": inaceptable en consulta.
