# 0013. Importar historial: leer PDF con pdf.js y agrupar por RUN

- **Estado:** Aceptada
- **Fecha:** 2026-12-20
- **Decide:** JuanDi (aprobó el importador genérico; delegó la elección técnica)

## Contexto
Los médicos tienen años de informes en PDF en carpetas de su computador, ordenadas a su manera (#62).
JuanDi pidió que la app los traiga **sin programarla para el orden de una carpeta en particular**.

## Decisión
- El médico elige una carpeta (`<input webkitdirectory>`: funciona en Chrome, Edge y Firefox, solo lectura).
  Se recorren todas las subcarpetas; los archivos originales nunca se modifican.
- El texto se saca con **pdf.js** (`pdfjs-dist`, `src/adapters/pdf/pdfText.ts`), solo de las 3 primeras páginas.
  Se carga recién al importar (no pesa en el arranque) y queda en el service worker para funcionar sin internet.
- Del texto se busca (`src/domain/historyImport.ts`):
  - **RUN** validado con el dígito verificador. Sin guion solo se acepta junto a "RUN/RUT/C.I./Historia".
    El RUN que aparece en muchos informes junto a RUN de pacientes distintos (el del médico) se ignora.
  - **Nombre** junto a "Paciente:" o "Nombre:"; si no, sugerido desde el nombre del archivo.
  - **Fecha** junto a "Fecha" (no la de nacimiento); si no, del nombre del archivo; si no, la fecha del archivo.
- **Nunca se adivina**: sin texto (escaneado), sin RUN o con varios RUN posibles va a "Por revisar", donde se
  asigna a mano o no se importa. Antes de guardar hay una revisión.
- Cada informe queda como una consulta `terminada` con `imported: { fileName, hash }` y su PDF original
  (`StoragePort.saveReportFile`). Sube a Drive en la carpeta de la consulta con su nombre original y otro PC
  lo trae. El hash (SHA-256) evita importar dos veces el mismo PDF.

## Consecuencias
- No hay OCR: los PDF escaneados se asignan a mano (OCR en el navegador pesa ~10 MB; se evaluará si hace falta).
- Solo PDF por ahora (no Word). Si los informes antiguos están en .docx, abrir un issue.
