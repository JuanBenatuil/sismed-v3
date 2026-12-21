# Plan: sincronía por lista completa (#95)

1. `domain/mergeConsultation.ts`: unión de tres vías, pura.
2. `CloudPort`: `putAppFile`, `deleteAppFile`, `fileInfo`, `notNamePrefixes`; Drive y nube en memoria (con
   papelera realista).
3. `application/backup.ts`: abiertas ocultas, cierre con confirmación, marca de descarte.
4. `application/pull.ts`: comparación completa, autocorrección y traspaso de archivos antiguos.
5. `application/consultations.ts`: escrituras en fila que no reviven ni editan una cerrada.
6. UI: aviso de consulta descartada en otro PC, texto del descarte y "Subiendo" solo cuando sube.
7. Pruebas: cada falla reproducida, uso al azar en tres PCs con red inestable y dos navegadores pasando de
   v23 a la nueva contra un Drive simulado.
