# 0009. Diseño visual: variante "Navy", limpia y consistente

- **Estado:** Aceptada
- **Fecha:** 2026-12-19
- **Decide:** JuanDi
- **Issue:** #27

## Contexto
La v2 tenía una identidad reconocible (teal, azul marino, logo del médico con estetoscopio), pero se
veía recargada y poco consistente. Para no rediseñar pantallas a mitad del desarrollo, antes de programar
se hizo un prototipo navegable de las pantallas clave del MVP en tres variantes:

- A · Clínico claro (menú lateral blanco).
- **B · Navy** (menú lateral azul marino, contenido claro).
- C · Minimal (barra superior, bordes muy redondeados, otra tipografía).

JuanDi probó el flujo completo (perfiles → pacientes → ficha → consulta en 3 pasos → PDF y envío,
con simulación sin conexión) y eligió **B · Navy** tal como está.

## Decisión
La interfaz de SisMed v3 usa la variante **Navy**, y toda pantalla nueva o cambio de UI sigue la guía
[`docs/DISENO.md`](../DISENO.md), que es la fuente de verdad de colores, tipografía, layout,
componentes y reglas de limpieza.

En corto:
1. Menú lateral azul marino `#12436B` con el logo; contenido sobre fondo gris azulado claro `#EEF2F6` en tarjetas blancas.
2. Un solo color de acción: teal `#0B7C86`. Un solo botón primario por zona.
3. Tipografía Inter, pocos tamaños, sin sombras salvo en elementos flotantes. (Actualizado 2026-12-19: Atkinson Hyperlegible Next y sin "tics de IA", ver `docs/DISENO.md` §8.)
4. El estado del respaldo (Drive / sin conexión) siempre visible en la cabecera; el modo offline se avisa con un banner, nunca bloquea.
5. Los colores, radios y tamaños salen de tokens (variables CSS), nunca de valores sueltos en un componente.

## Consecuencias
- Se puede implementar sin volver a discutir el look: la guía dice cómo se ve cada pieza.
- Cualquier IA o persona que toque UI debe leer `docs/DISENO.md`; AGENTS.md y la plantilla de PR lo exigen.
- Un cambio visual que se salga de la guía (color nuevo, componente distinto, otro layout) necesita
  actualizar `docs/DISENO.md` en el mismo PR, y si es grande, un ADR nuevo que reemplace este.
- Queda fuera: modo oscuro y uso de la app desde el celular. SisMed es una app de computador; el celular solo
  sube fotos/videos vía QR con una página mínima (milestone 3) y los informes se ven en la app de Drive.

## Alternativas descartadas
- **A · Clínico claro** — muy limpio, pero pierde la identidad azul marino de la v2.
- **C · Minimal** — se aleja más de SisMed; barra superior con menos espacio para crecer en secciones.
- **Implementar directo sin prototipo** — más riesgo de rehacer pantallas después.
