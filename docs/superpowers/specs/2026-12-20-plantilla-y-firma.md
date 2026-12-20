# Plantilla del informe personalizable y firma (#57, #58)

Fecha: 2026-12-20 · Issues: #57, #58 · Depende de: #56 (PR 59)

## Objetivo

Que un médico deje el PDF como sus informes de hoy (ej. nasofibroscopía: ficha con "Historia" y
"Comentario", fotos en grilla, conclusión y sugerencias numeradas, firma escaneada) **desde la app**,
sin editar un JSON y sin que la marca de un centro entre al código.

## Qué se hace

1. **Motivo de la consulta** (`Consultation.reason`, máx. 120): campo de una línea en el paso Informe,
   junto al examen. Va como fila propia en la ficha del PDF cuando tiene texto.
2. **Rótulos de la ficha por diseño** (`PdfDesign.labels.run` / `.reason`, máx. 20): ej. "Historia" en vez
   de "RUN" y "Comentario" en vez de "Motivo". El campo de la consulta usa el mismo rótulo.
3. **Editor de diseños en Ajustes**: crear, editar y duplicar un diseño (nombre, encabezado
   claro/franja/centrado, nombre del centro, lema, logo, 3 colores y rótulos) con **vista previa en vivo**
   de un informe inventado. Se agrega "Exportar" para llevar un diseño a otra cuenta con "Importar".
4. **Firma** (`Profile.signature`, PNG/JPEG ≤ 300 mil caracteres): se sube en el perfil, se achica en el
   navegador (máx. 600×240, PNG; si pesa, JPEG) y se dibuja centrada sobre la línea de firma.

El texto base por tipo de estudio ya existía (Plantillas de informe, #35) y las secciones
(CONCLUSIÓN, SUGERENCIAS, listas numeradas) ya las reconoce el PDF (#56).

## Fuera de alcance

- Firma electrónica avanzada con certificado: se decide aparte si se pide.
- Elegir qué filas de la ficha aparecen u ordenar secciones: no hizo falta para los informes de ejemplo.
- Importador de historial de PDFs: va en su propio issue/hilo.

## Datos

Todo vive en el perfil (localStorage + perfiles.json en Drive). Logos y firma son data URLs con tope de
tamaño; los datos que llegan de afuera se limpian con `cleanDesign` y `parseProfiles`.
