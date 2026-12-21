# Plan: inicio rápido de consulta (#64)

1. `StoragePort.listConsultationsOn(fecha)` en Dexie (índice `date` existente), memoria y `SyncingStorage`; caso en `storageContract`.
2. `application/quickStart.ts`: `matchQuickQuery` (qué hacer con lo escrito), `quickTarget` y `todaysConsultations`, con tests.
3. `ui/screens/InicioScreen.tsx` + estilos `.quick*` en `base.css` (tokens, cabe en 1280×600, listas con scroll propio).
4. `App.tsx`: vista `inicio` por defecto, ítem de menú con icono `home`, `startConsultation` compartido con la ficha.
5. Ajustar tests de App/Consulta que asumían abrir en Pacientes; tests nuevos del flujo.
6. `docs/DISENO.md` §4 con la pantalla Inicio.
