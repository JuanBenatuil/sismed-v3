# 0010. PDF del informe con pdf-lib

- **Estado:** Aceptada
- **Fecha:** 2026-12-19
- **Decide:** JuanDi (delegó la elección técnica)

## Contexto
ADR 0005 pide generar el PDF del informe en el navegador, con membrete, datos del paciente, texto e
imágenes, y adjuntarlo a un correo (issue #15). Necesitamos el PDF como archivo (bytes), no solo
"imprimir la página".

## Decisión
Usar **pdf-lib** (`src/application/reportPdf.ts`):
- Genera los bytes del PDF sin servidor ni DOM, así se prueba con Vitest y sirve igual para descargar y para adjuntar.
- Fuente estándar Helvetica (sin descargar fuentes): cubre español (tildes, ñ, comillas). Los caracteres que no
  puede dibujar (emojis) se omiten.
- Fotos JPEG/PNG se incrustan tal cual; otros formatos se pasan a JPEG en la UI antes.
- Diseño carta (#56), de documento impreso y no de app: arriba el logo del centro (o su nombre) y a la derecha el
  tipo de examen en serif con la fecha; ficha del paciente como tabla con líneas finas; fotos en grilla (hasta 4
  por fila) antes de la descripción; texto con su estructura (rótulos "Nariz:" en negrita, secciones en mayúsculas
  como CONCLUSIÓN, listas numeradas); firma a la derecha; franja azul al pie con el centro y el contacto. Paleta
  propia del PDF (azul tinta `#1F2A47`, acento menta `#7FCFC8`), Helvetica para el texto y Times para títulos.
- Tres encabezados a elegir en Ajustes: **claro** (logo y centro a la izquierda, examen a la derecha), **franja**
  (franja azul a sangre, pide el logo claro) y **centrado**. El centro lleva un lema opcional.
- El logo se sube en Ajustes, se achica a 600 px y se guarda en el perfil como data URL (viaja con el perfil a la
  nube). Nunca se guarda en el repo.
- Membrete: mientras no existan perfiles (#9) se guarda en este equipo desde Ajustes.

## Consecuencias
- El texto se ubica a mano (cortar líneas, saltos de página): más código propio, pero simple y sin sorpresas.
- pdf-lib pesa varios cientos de KB: se carga bajo demanda al abrir el paso "PDF y envío" (queda en caché para uso offline).

## Alternativas descartadas
- `@react-pdf/renderer`: más cómodo para maquetar, pero mucho más pesado y con su propio motor de layout.
- Imprimir HTML (`window.print`): no entrega un archivo para adjuntar al correo y depende del diálogo de impresión.
- jsPDF: similar, pero la API para imágenes y medición de texto es menos clara.
