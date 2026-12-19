# Consulta: fotos, selección e informe (issues #11, #12, #13)

## Objetivo
Desde la ficha, el médico abre una consulta y en dos pasos captura fotos y escribe el informe.
Todo queda guardado en el equipo al instante (local primero). PDF y envío (#14, #15) van en el bloque siguiente.

## Decisiones
- **Una consulta en curso por paciente.** "Nueva consulta" reabre el borrador si existe ("Continuar consulta").
- **Captura** con `getUserMedia` (el endoscopio USB es una cámara más), como CaptureMed: botón, barra espaciadora
  y Enter (los pedales USB suelen mandar una de esas teclas). No captura si el foco está en un campo de texto.
  Cámara elegida recordada **por PC** en `localStorage`; si ya no está, abre cualquiera. Botón "Reconectar cámara".
  Fallback: "Agregar desde archivo". Errores de permiso/ocupada/no encontrada con mensaje claro.
- **Fotos** en JPEG 0,92 a la resolución de la cámara (ideal 1920×1080). Datos (`Photo`) y la imagen (`Blob`) en
  tablas separadas de Dexie (v2 del esquema) para listar sin cargar imágenes. Máximo 60 por consulta.
- **Selección/orden:** toda foto nueva entra al informe; clic la quita o la vuelve a poner (al final).
  En el paso Informe se ordenan con ↑/↓ y se rotulan (máx. 60 caracteres).
- **Informe = texto plano** (sin HTML: cierra el XSS de la v2 por diseño). Plantilla por defecto de nasofibroscopía.
  Autoguardado 0,5 s después de dejar de escribir y al salir del campo o la pantalla. Máximo 20.000 caracteres.
  Formato enriquecido y plantillas por médico quedan para después (requieren perfiles, #9).
- Nada se borra en este bloque (no hay botón eliminar foto); quitar del informe basta.

## Fuera de alcance
PDF, correo, borrar fotos, video, plantillas editables, sincronización con Drive.
