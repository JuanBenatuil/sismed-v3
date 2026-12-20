# Plan: importar historial (#62)

1. Dominio `historyImport.ts`: RUN (con DV y rótulo), nombre, fecha, tipo de examen. Tests con RUN ficticios.
2. `StoragePort.saveReportFile/getReportFile` (Dexie v4 `reportFiles`, memoria, contrato). `SyncingStorage` lo deja en la bandeja como `pdf`.
3. Respaldo: el PDF importado sube con su nombre original (`reportFileName`); `pull` lo trae a otro PC.
4. Adaptador `pdf/pdfText.ts` con pdf.js (test en Node con un PDF hecho con pdf-lib).
5. Aplicación `historyImport.ts`: `scanFiles` → `buildPlan` (RUN del médico, duplicados, por revisar) → `withAssignments` → `commitImport`.
6. UI: `ImportarScreen` (inicio, leyendo, revisión, importando, listo), entrada en Ajustes, vista del PDF en Consulta, "Importada" en la ficha.
7. Service worker precachea el worker `.mjs` de pdf.js (offline).
8. Verificar con carpeta ficticia en el navegador (Playwright) en 1280×600.
