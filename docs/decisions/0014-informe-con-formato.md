# 0014. Informe con formato: texto con marcas mínimas y editor TipTap, nunca HTML

- **Estado:** Aceptada
- **Fecha:** 2026-12-21
- **Decide:** JuanDi (pidió el formato tipo Word tras la prueba en consulta)
- **Issue:** #68

## Contexto
En la prueba real, la médica pidió escribir el informe "estilo Word": subtítulos, negritas,
sangría/tabulación y listas. Hasta ahora era texto plano (ADR 0005), en parte para no repetir el
XSS de la v2, que guardaba HTML y lo mostraba con `dangerouslySetInnerHTML`. El PDF ya adivinaba
algo de estructura del texto plano ("CONCLUSIÓN:" como sección, "Nariz:" en negrita).

## Decisión
- El informe y las plantillas se siguen guardando como **texto** (`report: string`), con un formato
  mínimo y cerrado (`src/domain/reportDoc.ts`): `## Subtítulo`, `**negrita**`, `*cursiva*`,
  `++subrayado++`, `- ítem`, `1. ítem`, tabulaciones al inicio = sangría o nivel de lista, `\` para
  dejar un carácter literal. Nada más se interpreta; `<` y `>` son texto.
- Editor visual con **TipTap 3** (ProseMirror) en `ui/components/ReportEditor.tsx`. Entra y sale
  como JSON de ProseMirror convertido desde/hacia esos bloques (`ui/reportEditorDoc.ts`); no se
  guarda ni se carga HTML. Lo pegado pasa por el esquema del editor, que solo admite párrafo,
  subtítulo, listas, negrita, cursiva y subrayado.
- El PDF lee los mismos bloques y dibuja cada trozo con su fuente (Helvetica normal, negrita,
  oblicua), subrayado, sangría y listas anidadas numeradas.
- Un texto antiguo sin marcas se interpreta como lo hacía el PDF (mayúsculas → subtítulo,
  "Rótulo:" → negrita), así los informes viejos se ven igual en el editor y en el PDF.

## Consecuencias
- Sin HTML guardado no hay XSS posible desde un informe o una plantilla sincronizada.
- El informe sigue siendo un string: no cambia la sincronización con Drive, las plantillas ni el
  importador. El texto guardado tiene marcas, así que el largo guardado sube a 30.000 y el editor
  limita a 20.000 caracteres visibles.
- TipTap suma ~100 kB al paquete (se carga igual sin internet, va en el service worker).
- Tab dentro del editor sangra (como en Word); para salir del editor con el teclado se usa el mouse
  o Mayús+Tab al inicio.

## Alternativas descartadas
- Guardar HTML y sanitizarlo (DOMPurify): repite el riesgo de la v2 y obliga a sanitizar en cada
  lugar que lo muestre.
- Guardar el JSON de ProseMirror: atado a la librería, más difícil de leer en Drive y de migrar.
- Markdown completo con una librería: más sintaxis de la necesaria (enlaces, imágenes, HTML embebido).
- Botones que insertan marcas en un textarea: las marcas quedan a la vista, nada "tipo Word".
