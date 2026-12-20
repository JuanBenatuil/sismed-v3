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
- Diseño carta (#56): membrete en cada página, ficha del paciente en una caja, fotos en grilla (hasta 4 por fila)
  antes de la descripción, texto con su estructura (rótulos "Nariz:" en negrita, secciones en mayúsculas como
  CONCLUSIÓN, listas numeradas), bloque de firma, contacto al pie y "N / total" si hay más de una página.
- Membrete: mientras no existan perfiles (#9) se guarda en este equipo desde Ajustes.

## Consecuencias
- El texto se ubica a mano (cortar líneas, saltos de página): más código propio, pero simple y sin sorpresas.
- pdf-lib pesa varios cientos de KB: se carga bajo demanda al abrir el paso "PDF y envío" (queda en caché para uso offline).

## Alternativas descartadas
- `@react-pdf/renderer`: más cómodo para maquetar, pero mucho más pesado y con su propio motor de layout.
- Imprimir HTML (`window.print`): no entrega un archivo para adjuntar al correo y depende del diálogo de impresión.
- jsPDF: similar, pero la API para imágenes y medición de texto es menos clara.
