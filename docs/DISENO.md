# Guía de diseño de SisMed v3 (variante Navy)

> Fuente de verdad del aspecto de la app. Decisión: [ADR 0009](decisions/0009-diseno-visual-navy.md).
> Si un PR cambia cómo se ve algo, actualiza esta guía en el mismo PR.

**Idea central:** la v2 tenía buena identidad pero estaba recargada. v3 se ve **tranquila y clínica**:
mucho blanco, un solo color de acción, poca información por pantalla y siempre claro qué hacer después.

## 1. Tokens

Se definen una vez como variables CSS en `src/ui/theme/tokens.css` y los componentes **solo**
usan tokens. Nada de colores, radios ni tamaños sueltos en un componente.

### Colores

| Token | Valor | Uso |
|---|---|---|
| `--navy` | `#12436B` | Menú lateral, títulos del PDF, identidad |
| `--navy-active` | `#1F5A88` | Ítem activo del menú |
| `--nav-text` | `#C7DCEA` | Texto del menú |
| `--nav-muted` | `#A9C3D6` | Texto secundario en el menú |
| `--bg` | `#EEF2F6` | Fondo del área de contenido |
| `--surface` | `#FFFFFF` | Tarjetas, cabecera, campos |
| `--border` | `#DCE3EA` | Bordes de tarjetas y campos (1 px) |
| `--text` | `#16283A` | Texto principal |
| `--muted` | `#53647A` | Texto secundario, etiquetas |
| `--primary` | `#0B7C86` | **Único color de acción**: botón primario, selección, foco |
| `--primary-soft` | `#E1F1F3` | Fondos suaves, chip "Enviado", paso actual |
| `--primary-soft-text` | `#0A5E66` | Texto sobre `--primary-soft` |
| `--warn-bg` / `--warn-text` | `#FFF1DC` / `#7A4100` | Sin conexión, informe pendiente, en cola |
| `--info-bg` / `--info-text` | `#ECEEFF` / `#3B3A9E` | En bandeja de salida |
| `--ok` | `#12A37A` | Punto "respaldado" |
| `--offline` | `#D97706` | Punto "sin conexión" |
| `--danger` | `#B42318` | Errores (RUN inválido, fallos) |
| `--success-text` | `#0A6B4F` | Validación correcta |
| `--camera-bg` / `--camera-screen` | `#0D1B26` / `#05090D` | Vista de cámara (única zona oscura) y fondo de miniaturas |
| `--camera-text` / `--camera-muted` | `#CFE3EE` / `#9DB6C6` | Texto sobre la zona de cámara |
| `--rec` | `#E2483A` | Punto "en vivo" y del botón Capturar |

El teal brillante de la v2 (`#0E9AA7`) **no** se usa para texto ni botones con texto blanco: no cumple contraste.

### Tipografía
- **Inter** (400, 500, 600, 700), empaquetada con la app (`@fontsource-variable/inter`) para que funcione sin internet. Sin otras fuentes.
- Tamaños permitidos: 12 (etiquetas), 13 (secundario), 14 (base), 15 (títulos de tarjeta y texto del informe), 20 (título de pantalla), 24 (cifras), 30 (solo pantalla de perfiles).
- Pesos: 400 texto, 500 etiquetas, 600 títulos y botones, 700 cifras y marca.

### Forma y espacio
- Radio: `8px` tarjetas, botones y campos; `999px` chips y pasos; `50%` avatares.
- Espaciado en múltiplos de 4: separación entre bloques 20, padding de página 24 × 32, padding de tarjeta 16–24.
- Sin sombras, salvo elementos flotantes (menús desplegables, panel de respaldo, diálogos).
- Iconos de trazo (estilo Lucide/Feather, 18 px, grosor 2). Nunca emojis.

## 2. Layout

```
┌──────────┬──────────────────────────────────────────────┐
│  Logo    │ Cabecera: ‹ volver · contexto · Título   [● Respaldado en Drive] │
│ SisMed   ├──────────────────────────────────────────────┤
│          │ (banner "Sin conexión" si aplica)             │
│ Pacientes│                                              │
│ Consulta │   Contenido en tarjetas blancas               │
│ Ajustes  │   ancho máx. 1160 px                         │
│          │                                              │
│ (perfil) │                                              │
└──────────┴──────────────────────────────────────────────┘
```

- **Menú lateral** azul marino, ~220 px: logo arriba, secciones con icono + texto, perfil activo abajo ("Cambiar perfil"). Es una app de computador (ventana de 1280 px o más); no se diseña para celular.
- **Cabecera** blanca: botón volver (si hay de dónde volver), contexto en 12 px (ej. paciente y RUN), título en 20 px, y a la derecha el **chip de respaldo**.
- **Contenido**: tarjetas blancas con borde de 1 px sobre `--bg`. Máximo ~3 tarjetas visibles por fila.

## 3. Componentes

| Componente | Cómo es |
|---|---|
| Botón primario | Fondo `--primary`, texto blanco 14/600, alto 44, radio 8. **Uno por zona.** |
| Botón secundario | Blanco, borde `--border`, texto `--text`, alto 40. |
| Campo | Alto 42, borde `--border`, etiqueta arriba 13/500, ayuda o error debajo en 12. |
| Chip de estado | Píldora 12/600: Enviado (`--primary-soft`), Informe pendiente (`--warn`), En bandeja de salida (`--info`). |
| Tarjeta | Blanca, borde 1 px, radio 8, padding 16–24, título 15/600. |
| Pasos de consulta | Píldoras numeradas "1 Fotos · 2 Informe · 3 PDF y envío"; el actual en `--primary-soft`, los hechos con ✓. Se puede saltar entre pasos. |
| Chip de respaldo | Punto de color + texto: "Respaldado en Drive" (`--ok`), "Sin conexión · N pendientes" (`--offline`, fondo `--warn`) o, si no hay nube conectada, "Sin copia en la nube" (mismo estilo `--warn`). Al tocarlo abre el panel con la cola. |
| Banner sin conexión | Franja `--warn` bajo la cabecera: "Sin conexión. Puedes seguir trabajando: todo queda guardado en este equipo y se sube solo cuando vuelva internet." |
| Indicador de guardado | "✓ Guardado en este equipo y en Drive" (o solo "en este equipo" sin conexión), discreto, junto a los pasos. |
| Avatar | Círculo con iniciales; color del perfil (teal o navy). |
| Vista de cámara | Única zona oscura permitida (`#0D1B26`), con botón blanco grande "Capturar foto" y atajo pedal/espacio. |

## 4. Pantallas de referencia

El prototipo aprobado tiene estas pantallas (enlace en el issue #27):

1. **¿Quién atiende hoy?** — perfiles tipo Netflix sobre fondo navy, "Agregar perfil", cuenta conectada abajo.
2. **Pacientes** — buscador grande "Buscar por RUN o nombre", botón "Paciente nuevo", 3 cifras del día, lista de recientes con chip de estado.
3. **Paciente nuevo** — formulario en 2 columnas; el RUN se valida mientras se escribe.
4. **Ficha** — datos del paciente en una tarjeta, "Nueva consulta" como acción principal, consultas anteriores con miniaturas.
5. **Consulta** — 3 pasos: Fotos (cámara + miniaturas seleccionables), Informe (plantilla + editor + fotos elegidas), PDF y envío (vista previa del PDF + panel de envío).
6. **Ajustes** — tarjetas: cuenta y respaldo, perfil y membrete, plantillas, cámara.

## 5. Reglas para mantenerlo limpio (checklist de PR con UI)

- [ ] Usa solo tokens; ningún color, radio ni tamaño de letra nuevo sin agregarlo aquí.
- [ ] Un solo botón primario por zona; el resto, secundarios.
- [ ] Nada de sombras, degradados ni bordes de colores decorativos.
- [ ] Texto en español, corto y en "tú", sin jerga técnica ("Guardado en este equipo", no "persistido en IndexedDB").
- [ ] Ninguna pantalla se bloquea sin internet; los estados offline usan el banner y los chips de esta guía.
- [ ] Toda acción muestra su resultado (guardado, enviado, en cola) sin diálogos que interrumpan.
- [ ] Contraste ≥ 4.5:1, objetivos táctiles ≥ 44 px en acciones principales, `<label>` en cada campo, `aria-label` en botones de solo icono.
- [ ] Estados vacíos con una frase y la acción siguiente ("No hay pacientes que coincidan… · Registrar paciente nuevo").
- [ ] A prueba de balas (§6): todo texto tiene largo máximo y se trunca con "…" donde podría desbordar.
- [ ] Se ve bien en computador desde 1280 px (y no se rompe en una ventana más chica, ~1024 px).

## 6. A prueba de balas (regla para toda la interfaz)

Pedido de JuanDi: **la interfaz nunca se rompe**, aunque alguien escriba algo irreal (un nombre de 200 letras,
un correo larguísimo, una palabra sin espacios).

1. **Todo campo de texto tiene largo máximo**: `maxLength` en el input **y** validación al guardar, con el
   límite en un solo lugar (`LIMITS` en `src/domain/patient.ts`; cada entidad nueva define los suyos).
   Hoy: nombre 80, correo 100, previsión "Otra" 40, teléfono 20 (+ código de país 4).
2. **Todo texto variable que se muestra en una línea se trunca con "…"** (clase `.truncate` o equivalentes:
   nombres en listas, títulos de cabecera, datos de la ficha) y lleva `title` con el texto completo.
3. Textos de varias líneas (mensajes, estados vacíos) usan `overflow-wrap: anywhere` para cortar palabras sin espacios.
4. En flex/grid, el elemento que contiene texto lleva `min-width: 0` para poder encogerse.
5. Cada pantalla nueva se prueba con datos extremos (nombre de 80 letras sin espacios) antes de abrir el PR.

## 7. Formularios

- **Fecha de nacimiento**: tres campos (día escrito, mes en lista, año escrito con 4 dígitos), nunca el
  calendario del navegador. Debajo se muestra la edad calculada o el error.
- **Teléfono**: código de país visible y editable (+56 por defecto) separado del número; el placeholder no
  sugiere omitir el código.
- **Listas con "Otra"**: si se elige "Otra", aparece al lado un campo para escribir cuál.

