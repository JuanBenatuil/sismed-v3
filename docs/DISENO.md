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
| `--border` | `#DCE3EA` | Bordes de tarjetas y líneas (1 px) |
| `--field-border` | `#8595A6` (oscuro `#64788D`) | Borde de los campos donde se escribe: contraste 3:1 con la tarjeta |
| `--primary-hover`, `--danger-hover` | `#0A5E66`, `#8F1B12` | Botón primario y de peligro al pasar el mouse |
| `--text` | `#16283A` | Texto principal |
| `--muted` | `#53647A` | Texto secundario, etiquetas |
| `--primary` | `#0B7C86` | **Único color de acción**: botón primario, selección, foco |
| `--primary-soft` | `#E1F1F3` | Fondos suaves, fila bajo el mouse |
| `--primary-soft-text` | `#0A5E66` | Texto sobre `--primary-soft` |
| `--warn-bg` / `--warn-text` | `#FFF1DC` / `#7A4100` | Sin conexión, informe pendiente, en cola |
| `--info-bg` / `--info-text` | `#ECEEFF` / `#3B3A9E` | En bandeja de salida |
| `--danger` | `#B42318` | Errores (RUN inválido, fallos) |
| `--success-text` | `#0A6B4F` | Validación correcta |
| `--camera-bg` / `--camera-screen` | `#0D1B26` / `#05090D` | Vista de cámara (única zona oscura) y fondo de miniaturas |
| `--camera-text` / `--camera-muted` | `#CFE3EE` / `#9DB6C6` | Texto sobre la zona de cámara |
| `--rec` | `#E2483A` | Punto "en vivo" y del botón Capturar |

**Modo oscuro** (Ajustes → Apariencia: Claro, Oscuro o Automático, que sigue a Windows; se guarda por computador y
por defecto es claro): el bloque
`:root[data-theme='dark']` de `tokens.css` redefine superficies, textos y avisos. El botón primario no
cambia. El PDF, el QR a pantalla completa y el fondo de firmas y logos quedan siempre en claro.
**Tamaño de letra** (mismo lugar): Normal, Grande (×1,15) o Muy grande (×1,3) sobre los `--fs-*`.
Todo tamaño de texto usa esos tokens.

Para texto usa `--primary-soft-text` o `--heading`, no `--primary` ni `--navy` (no contrastan en oscuro).

El teal brillante de la v2 (`#0E9AA7`) **no** se usa para texto ni botones con texto blanco: no cumple contraste.

### Tipografía
- **Atkinson Hyperlegible Next** (variable), empaquetada con la app (`@fontsource-variable/atkinson-hyperlegible-next`) para que funcione sin internet. Sin otras fuentes. La diseñó el Braille Institute para máxima legibilidad (distingue 0/O, 1/l/I): calza con médicos leyendo RUNs y nombres todo el día, y no es la Inter que usa toda app hecha con IA.
- Números que se comparan en columnas (RUN, fechas, edades) usan la clase `.num` (cifras tabulares).
- Tamaños permitidos: 12 (etiquetas), 13 (secundario), 14 (base), 15 (títulos de tarjeta y texto del informe), 20 (título de pantalla), 24 (cifras), 30 (solo pantalla de perfiles).
- Pesos: 400 texto, 500 etiquetas, 600 títulos y botones, 700 cifras y marca.

### Forma y espacio
- Radio: `6px` tarjetas y listas (`--radius`), `4px` botones, campos y badges (`--radius-control`). Nada en forma de píldora salvo el botón Capturar de la cámara.
- Espaciado en múltiplos de 4: separación entre bloques 20, padding de página 24 × 32, padding de tarjeta 16–24.
- Sin sombras, salvo elementos flotantes (menús desplegables, panel de respaldo, diálogos).
- Iconos de trazo (estilo Lucide/Feather, 18 px, grosor 2). Nunca emojis.

## 2. Layout

```
┌──────────┬──────────────────────────────────────────────┐
│  Logo    │ Cabecera: ‹ volver · contexto (opcional) · Título │
│ SisMed   ├──────────────────────────────────────────────┤
│          │ (banner "Sin conexión" si aplica)             │
│ Inicio   │                                              │
│ Pacientes│   Contenido en tarjetas blancas               │
│ Enviados │                                              │
│Plantillas│   ancho según la pantalla (§9)               │
│ Correo   │                                              │
│ Ajustes  │                                              │
│ respaldo │                                              │
│ (perfil) │                                              │
└──────────┴──────────────────────────────────────────────┘
```

- **Menú lateral** azul marino, ~220 px: logo arriba, secciones con icono + texto (la activa es una franja de borde a borde, sin esquinas redondeadas), y abajo el **estado del respaldo** y el perfil activo ("Cambiar perfil"). Es una app de computador; en ventanas chicas y celular se adapta (§9) sin cambiar su contenido.
- **Menú**: Inicio, Pacientes, Enviados, Plantillas, Correo y Ajustes (#85, #100, #123, #125). No hay ítem "Consulta": las consultas se abren desde Inicio (sin terminar) o desde la ficha, y el menú marca la sección de donde se abrió.
- **Cabecera** blanca: botón volver (si hay de dónde volver), contexto en 12 px **solo si aporta** (nunca "SisMed" ni repetir la sección) y título en 20 px. Mide 72 px de alto con o sin contexto y botones, para que el contenido no salte entre pantallas (crece con la letra grande). A la derecha, acciones secundarias de la pantalla si hacen falta (ej. "Descartar consulta").
- **Cabecera de la consulta** (#116): el título es el **nombre del paciente**, porque lo que no se puede confundir es de quién es la consulta; debajo, en 13 px, RUN · examen · fecha. Los pasos y "Guardado en este equipo" van en la misma línea, a la derecha, y ese alto lo gana la cámara. Si no caben (ventana angosta, letra Muy grande) bajan a su propia fila. "Datos del paciente" usa la misma cabecera. Bajo ella, los márgenes y separaciones son de 16.
- **Contenido**: tarjetas blancas con borde de 1 px sobre `--bg`. Máximo ~3 tarjetas visibles por fila.

## 3. Componentes

| Componente | Cómo es |
|---|---|
| Botón primario | Fondo `--primary`, texto blanco 14/600 centrado, alto 44, radio `--radius-control`. **Uno por zona.** |
| Botón secundario | Blanco, borde `--border`, texto `--text` centrado, alto 44 como el primario, para que en una misma fila queden parejos. |
| Al pasar el mouse | Botones, menú y filas cambian de color en 0,12 s: primario `--primary-hover`, secundario fondo `--bg` y borde `--field-border`, menú a medio camino de `--navy-active`. Nada se mueve ni crece. |
| Campo | Alto 42, borde `--field-border`, etiqueta arriba 13/500, ayuda o error debajo en 12. |
| Estado de una consulta | Texto 13/600 sin fondo (`.status`): Enviado en `--primary-soft-text`, Borrador / Informe pendiente en `--warn-text`. Una terminada cuyo informe no se envió dice "Terminada sin enviar" en `--warn-text` con el triángulo `warning`, igual en Inicio, la ficha y la consulta (`StageLabel`, #116). Sin píldora. |
| Tarjeta | Blanca, borde 1 px, radio `--radius`, padding 16–24, título 15/600. |
| Pasos de consulta | Texto "Fotos › Elegir fotos › Informe › Envío" en la cabecera, que indica dónde vas (el actual en `--text` 600 con una línea `--primary` debajo, el resto `--muted`). Cada paso es cliqueable para ir y volver (subrayado al pasar el mouse). Abajo, una **barra fija** igual en todos los pasos: "‹ Atrás: …" a la izquierda, "Paso N de 4: qué hacer" al centro (el número es siempre el mismo para cada paso, aunque Fotos ya no se muestre) y el botón primario "Siguiente: … ›" a la derecha (#66). En Fotos solo se mira lo tomado; se eligen y ordenan en "Elegir fotos" (grilla grande + orden a la derecha). Las fotos **crecen según cuántas haya** hasta llenar el panel sin desplazarlo; si para caber quedarían de menos de 180 px, la grilla se desplaza (`usePhotoColumns`, #116). Ahí **todas las fotos se ven nítidas**, porque hay que compararlas: las elegidas llevan borde `--primary` y su número, las demás un cuadro vacío. "Ampliar" (al pasar el mouse o con Tab; siempre visible en pantallas táctiles) abre la foto entera en grande, con flechas para pasar a la siguiente y el botón para elegirla o quitarla (#116). El motivo es obligatorio para pasar al envío: si falta, se marca el campo y se le da el foco (#81). En el paso Envío el botón de la barra es "Terminar consulta" y pide confirmar en una ventana (dice que ya no se podrá editar y cuántas fotos no elegidas se borran). Si el informe no se ha enviado, antes aparece otra, de advertencia, que lo dice; si ya se envió, solo sale la primera (#116). Es secundario mientras el informe no se envía, para no competir con "Enviar por correo"; al enviarse (o quedar en la bandeja de salida, o si no hay cuenta para enviar) toma el color y "Enviar de nuevo" pasa a secundario (#116). Una consulta terminada se ve solo lectura y sin pasos: en la cabecera, "Terminada · solo lectura" (o "Terminada sin enviar · solo lectura" en `--warn-text`) y el botón "Nueva consulta"; abajo, PDF, fotos del informe y "Descargar PDF" (#82); el correo se puede corregir y enviar (o reenviar) desde ahí, con su asunto y su mensaje editables (#112, #123). En Envío, la sección **Adjuntos** va antes del asunto y del mensaje (#120) y lista el PDF y los archivos sumados (enlace, tamaño, "Quitar"), con el botón "Subir video desde el celular" y el enlace "u otro archivo". El QR se abre a **pantalla completa** en blanco: título grande, QR de ~56 % del alto y una línea de estado (Esperando el celular… / Recibiendo: N MB… / Listo) (#83). Al cerrarlo, el video se sigue recibiendo y su avance queda en Adjuntos. El mensaje toma el alto de su texto. Los botones de enviar y descargar quedan fijos al pie de la tarjeta (#112) y, sobre ellos, la confirmación "✓ Enviado a …" con la fecha y la hora, una sola vez, en una caja `--primary-soft` (`.sent`). En el celular, que no muestra PDF dentro de una página, la app dibuja las hojas ella misma (`PdfView`, #114); en el computador se usa el visor del navegador. Sin píldoras ni números en círculos. |
| Editor del informe | Barra de formato blanca sobre el texto: "Subtítulo" en palabra, N / K / S (negrita, cursiva, subrayado), iconos de lista y sangría. Botón activo con borde `--primary` y fondo `--primary-soft`. Subtítulos 15/600 en `--navy`; viñetas y números en `--navy`. Sin colores ni tamaños de letra libres (ADR 0014). |
| Dato automático (#120) | En el correo del informe, lo que se completa solo (nombre, fecha…) es una ficha `.mail-field` dentro del texto: fondo `--primary-soft`, texto `--primary-soft-text` 500, radio `--radius-control`; se borra entera. Se agrega con botones chicos agrupados (Paciente, Consulta, Médico) bajo el mensaje. |
| Estado del respaldo | Al pie del menú, icono + texto, sin píldora ni punto: "Guardado solo en este equipo" + enlace "Conectar Google Drive"; "Copia en Drive al día"; "Sin internet · Se sube a Drive al volver" (texto cálido). Mientras sube, dice qué: "Faltan 12 fotos y 1 correo por subir" (#127), o "Subiendo informes / 63 de 150 importados · unos 8 min / Puedes cerrar la app." (#133). Si nada avanza en un minuto o Drive falla, en texto cálido: "La subida no avanza", el motivo y "Reintentar" (#133). Los textos salen de `ui/pending.ts`, iguales aquí, al cerrar y en Ajustes. Al tocarlo abrirá el panel con la cola. |
| Banner sin conexión | Franja `--warn` bajo la cabecera: "Sin conexión. Puedes seguir trabajando: todo queda guardado en este equipo y se sube solo cuando vuelva internet." Si hay fotos sin copia en Drive, dice cuántas (#127). |
| Fotos sin copia en Drive (#127) | La misma franja con borde `--warn-border`, triángulo y "Subir ahora" (`CopyBanner`, `.banner--action`): "12 fotos están solo en este computador. Todavía no tienen copia en Drive." Solo cuando la subida está detenida (permiso vencido o falla); mientras suben con normalidad, basta el pie del menú. |
| Cerrar con algo por subir (#127) | El navegador pregunta antes de cerrar (su texto no se puede cambiar, ni bloquear el cierre). Quien se queda ve una ventana de advertencia con cuántas fotos faltan, "Subir ahora" si está detenida, y al terminar "Listo, ya puedes cerrar" (`CloseGuard`). Una importación no frena el cierre: sigue al volver a abrir la app (#133). |
| Indicador de guardado | "✓ Guardado en este equipo y en Drive" (o solo "en este equipo" sin conexión), discreto, junto a los pasos en la cabecera. |
| Lista de pacientes | Tabla: Nombre · RUN · Edad · Previsión · Actualizado, con encabezados de columna. **Sin avatares de iniciales** (solo los perfiles de médico llevan avatar). |
| Avatar | Solo en la pantalla de perfiles: círculo con iniciales; color del perfil (teal o navy). |
| Aviso en la tarjeta | `.notice`: caja `--info-bg` (o `--warn-bg` con borde `--warn-border` si pide decidir algo), texto 14, una frase en negrita y a lo más un botón chico. Ej. "Este paciente ya vino antes." / "Tiene una consulta sin terminar" + "Seguir esa consulta". |
| Confirmación destructiva | Diálogo centrado (`.scrim` + `.dialog`, sombra flotante): pregunta como título, qué se borra y qué queda, "Volver" (foco) y el botón rojo `--danger` con el verbo ("Descartar consulta"). Solo para acciones que borran datos. La de descartar dice cuántas fotos se van a la papelera y por cuánto tiempo se recuperan (#127). |
| Ventana de advertencia | La misma ventana con triángulo `warning` en `--warn-text` junto al título (`warning` en `ConfirmDialog`), cuando algo quedaría sin hacer: terminar sin enviar, enviar con partes de la plantilla sin escribir o con un adjunto que aún se sube. El botón de color es volver y seguir de todos modos va en blanco. No se usa en preguntas de rutina, para que siga llamando la atención (#116). |
| Teclado en ventanas | Toda ventana usa `useModal`: el foco entra a ella, Tab no sale a la pantalla de atrás, Escape cierra y el foco vuelve a donde estaba (#116). |
| Cambios sin guardar | Al salir de Plantillas con cambios sin guardar (menú, "Cambiar" perfil, conectar Drive, "Actualizar") se abre una ventana (`.dialog--wide`) que pide decidir: "Seguir editando" (foco; también Escape), "Descartar cambios" y "Guardar y salir" (primario). Si falta un dato obligatorio no se sale: se muestra el error y el foco va a ese campo. El borrador en el equipo sigue de respaldo si se cierra la app. Otra pantalla se suma con `useUnsaved` (#118). |
| Vista de cámara | Única zona oscura permitida (`#0D1B26`), con botón blanco grande "Capturar foto" y atajo pedal/espacio. Espacio y Enter sacan foto aunque el foco haya quedado en un botón por un clic o la lista "Cambiar cámara" esté abierta; no lo hacen con una ventana abierta ni si se llegó con Tab a otro botón. La lista de cámaras es propia, no un `<select>`: el del navegador se queda con las teclas (#112). |

## 4. Pantallas de referencia

El prototipo aprobado tiene estas pantallas (enlace en el issue #27):

1. **¿Quién atiende hoy?** — perfiles tipo Netflix sobre fondo navy, "Agregar perfil", cuenta conectada abajo.
1. **Inicio** (#85) — la app abre aquí tras elegir perfil. Casi siempre el paciente es nuevo: arriba un botón grande "Nueva consulta" (atajo N). Debajo, "Sin terminar": consultas abiertas de cualquier día; cada una dice dónde quedó ("Quedó en Informe", o "Enviada, falta terminar") y lleva "Seguir" y "Descartar", que está en gris y se pone rojo solo al apuntar la fila, para no competir con "Seguir". Un clic en cualquier parte de la fila, salvo "Descartar", sigue la consulta. Si la lista queda angosta (ventana chica o letra grande), la fila pasa a dos líneas. Si hay consultas descartadas, junto al total aparece "Papelera (N)", que abre la lista para recuperarlas (#127). A la derecha, "Terminadas": el historial de todas las terminadas, de cualquier día, por cuándo se terminaron (la última primero) y agrupadas por día ("Hoy", "Ayer", la fecha); si la consulta es de otro día, la fila lo dice ("Consulta del 22 dic 2026"). Se ven 30 y el resto con "Ver anteriores" (#124). No se buscan pacientes aquí (eso es Pacientes).
1. **Datos del paciente** (#85) — paso previo a Fotos, con "Paciente › Fotos › …" arriba y la barra Cancelar / "Siguiente: Fotos ›". El RUN va primero: si es nuevo se completan nombre, correo, fecha y previsión; si ya vino, se rellenan sus datos y se avisa su última consulta; si tiene una sin terminar, se ofrece "Seguir esa consulta" o empezar otra.
1. **Saludo del paciente** (#131) — dos botones "Estimada" y "Estimado" (`SalutationPicker`), del alto de un campo; el marcado lleva borde `--primary` y fondo `--primary-soft`, y otro clic lo desmarca. En un paciente nuevo llega marcado el que sugiere el primer nombre; en uno que ya existe no se marca solo. En Datos del paciente van al lado del nombre, para no sumar alto; en el formulario de la ficha y en Envío, como campo propio (en Envío, solo si el correo usa la ficha "Estimado/a"). En Correo, sobre la vista previa, "Estimada · Estimado · Sin elegir" cambian el paciente de ejemplo.
2. **Pacientes** — buscador grande "Buscar por RUN o nombre", botón "Paciente nuevo" y tabla de pacientes recientes.
3. **Paciente nuevo** — formulario en 2 columnas, en el mismo orden que Datos del paciente: RUN solo en la primera fila, nombre, correo, fecha y previsión; al final, teléfono. El RUN se valida mientras se escribe.
4. **Ficha** — datos del paciente en una tarjeta, "Nueva consulta" como acción principal (pasa por Datos del paciente con su RUN puesto), consultas anteriores en filas: examen y fecha, motivo, hasta 4 miniaturas de las fotos del informe ("+3" si hay más) y estado, con las mismas palabras que Inicio ("Quedó en Informe"). Las importadas y las sin fotos no llevan miniaturas.
5. **Consulta** — 4 pasos: Fotos, Elegir fotos, Informe y Envío (ver "Pasos de consulta"). Mientras no esté terminada, "Descartar consulta" en la cabecera.
6. **Plantillas** (#100) — textos de informe por examen: elegir, editar, agregar y eliminar. El diseño del PDF no va aquí, sigue en Ajustes.
7. **Enviados** (#125) — informes de los últimos 30 días. A la izquierda, "Por confirmar": primero los que rebotaron ("No llegó: el correo rebotó" en `--danger` con el triángulo, y "Corregir correo", que abre la consulta), después los que llevan días sin respuesta, con "Marcar recibido". A la derecha, "Recibidos": los que el paciente respondió y los marcados a mano, que se pueden quitar. Arriba, cuándo se revisó Gmail o, si falta el permiso, un aviso con "Activar seguimiento".
8. **Correo** (#120, #123) — asunto y mensaje con que se envía el informe a la izquierda, y cómo le llega al paciente a la derecha: el mismo HTML que se envía, siempre en claro, con la casilla para quitar la **firma al pie** (#126: logo del diseño del PDF, línea del color de acento, nombre y contacto).
9. **Ajustes** — perfil (con "Dirección, teléfono y correo" aparte, que van al pie del PDF) a la izquierda; apariencia (tema y tamaño de letra), cuenta y respaldo, diseño del PDF e informes antiguos a la derecha. Cada columna se desplaza sola y, mientras quede algo más abajo, lo dice una franja al pie: "Más opciones abajo" (`SettingsColumn`), que al hacer clic baja (#116).

## 5. Reglas para mantenerlo limpio (checklist de PR con UI)

- [ ] Usa solo tokens; ningún color, radio ni tamaño de letra nuevo sin agregarlo aquí.
- [ ] Un solo botón primario por zona; el resto, secundarios.
- [ ] Nada de sombras, degradados ni bordes de colores decorativos.
- [ ] Ninguno de los "tics de IA" de §8.
- [ ] Cabe sin scroll en 1280×600 y crece en proporción en 1920×950 (§9).
- [ ] Texto en español, corto y en "tú", sin jerga técnica ("Guardado en este equipo", no "persistido en IndexedDB").
- [ ] Ninguna pantalla se bloquea sin internet; los estados offline usan el banner y el estado del respaldo de esta guía.
- [ ] Toda acción muestra su resultado (guardado, enviado, en cola) sin diálogos que interrumpan.
- [ ] Contraste ≥ 4.5:1, objetivos táctiles ≥ 44 px en acciones principales, `<label>` en cada campo, `aria-label` en botones de solo icono.
- [ ] Estados vacíos con una frase y la acción siguiente ("No hay pacientes que coincidan… · Registrar paciente nuevo").
- [ ] A prueba de balas (§6): todo texto tiene largo máximo y se trunca con "…" donde podría desbordar.
- [ ] Si algo se mueve, cumple §10: corto, sin hacer esperar y apagado con las animaciones de Windows.
- [ ] Se ve bien en computador desde 1280 px, y no se rompe ni pide desplazamiento lateral en 1024, 800 y 390 px de ancho (§9).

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
- **Errores**: al guardar o seguir, el foco va al primer campo con error (`focusInvalid`).
- **RUN**: al salir del campo queda con puntos y guion.
- **Correo del paciente**: es opcional, pero si falta se avisa ahí mismo que sin él no se puede enviar el informe.
- **Listas con "Otra"**: si se elige "Otra", aparece al lado un campo para escribir cuál.

## 8. Sin look de IA (lo que no hacemos)

Pedido de JuanDi (2026-12-19): que la app no se vea como "AI slop". Estos detalles delatan una interfaz
hecha con IA y **no se usan** en SisMed, salvo que JuanDi lo pida:

- **Píldoras con punto de color** para estados ("● Sin copia en la nube", "● Live"). Un estado normal es
  texto; el color se guarda para lo que de verdad requiere atención.
- **Indicadores que no cambian nada**: puntos verdes "en línea", badges "Nuevo", animaciones de pulso.
- **Avatares de iniciales** en cada fila de una lista de datos. Única excepción: las tarjetas grandes de
  "¿Quién atiende hoy?" al elegir perfil (pocos perfiles, pantalla de bienvenida; pedido de JuanDi 2026-12-20).
- **Pasos con números en círculos** dentro de píldoras.
- **Etiqueta chica sobre el título** que no aporta ("SisMed" encima de "Pacientes").
- **Inter para todo**, degradados morado-azul, texto con degradado, glassmorphism, brillos.
- **Todo dentro de tarjetas**, tarjetas dentro de tarjetas, grillas de tarjetas iguales con icono arriba.
- **Barra de color en un solo lado** de una caja redondeada.
- **El mismo radio grande en todo**: botones, campos, tarjetas y badges con la misma esquina redonda.
- **Emojis como iconos** o un icono decorativo en cada botón y título.
- **Cifras gigantes de "dashboard"** (número enorme + etiqueta chica) sin una decisión detrás.
- **Textos de relleno**: "Potencia tu consulta", "Todo en un solo lugar", o explicaciones técnicas para el usuario.

Fuentes: [The Fountain Institute](https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui),
[Kosta Canatselis](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c),
[Noqta](https://noqta.tn/en/blog/ai-design-slop-overused-ui-patterns-fix-2026),
[yage.ai](https://yage.ai/share/llm-ui-smells-two-step-audit-en-20261212.html).

## 9. Cabe en la pantalla, proporcional

Pedido de JuanDi (2026-12-19): una pantalla de trabajo se ve **completa sin hacer scroll** en notebooks y
monitores comunes (de 1280×600 útiles hacia arriba), y en una pantalla grande **crece en proporción** en vez de
dejar espacio vacío. Solo hay scroll de página si es estrictamente necesario (ventana muy chica).

- El menú y la cabecera quedan fijos; el área de trabajo usa el alto libre (`.content--fill` + `.split--fill`).
- Lo que crece (vista de cámara, texto del informe) ocupa el espacio sobrante; los botones no se aplastan.
- Las listas largas (fotos, filas) se desplazan **dentro de su panel**, no la página.
- Inicio, Pacientes, la ficha (`.content--wide`) y la consulta usan todo el ancho; los formularios siguen con
  ancho máximo legible (`--content-max`).
- Probar cada pantalla nueva al menos en 1280×600, 1366×650, 1920×950 y 911×512 (notebook con Windows al 150 %),
  con las barras de desplazamiento a la vista y listas largas (12 fotos o más): si la página se angosta al
  aparecer una barra, algo se está saliendo de su panel.
- **Poco alto** (ventanas de más de 900 px de ancho y hasta 560 de alto, como Windows al 150 %): se compactan
  cabecera, márgenes y barra de pasos, y el nombre del paciente comparte línea con su RUN (con letra grande, no). Lo que se gana es para
  la cámara, las fotos y el informe (#116).

**Ventanas chicas y celular** (bloque final de `base.css`; la prioridad sigue siendo el computador):

| Ancho | Qué cambia |
|---|---|
| hasta 1100 px | Menú angosto (188 px), menos margen, la ayuda de la barra de pasos ocupa las líneas que necesite. |
| hasta 900 px | Las dos columnas se apilan, la pantalla se desplaza y la barra de pasos queda pegada abajo. |
| hasta 720 px (celular) | El menú pasa arriba; la tabla de pacientes muestra nombre, RUN, edad y previsión en dos líneas. |

Los botones y los pasos nunca parten su texto en dos líneas (`white-space: nowrap`).

## 10. Movimiento

Elegido por JuanDi (2026-12-23, #116). El movimiento explica algo que acaba de pasar; no adorna.

| Momento | Qué se ve | Duración |
|---|---|---|
| Capturar foto | La nueva aparece en la lista y las demás se corren; la que pasa a otra fila aparece en su lugar. El destello de la cámara se mantiene. | 0,18 s |
| Elegir foto | El borde y el número aparecen suaves. | 0,12 s |
| Ordenar fotos | La foto se desliza a su nuevo lugar, por encima de la otra. | 0,20 s |
| Ventanas de confirmación | Entran con un leve ascenso (8 px). | 0,16 s |
| Cambiar de paso | El contenido entra con un fundido. | 0,12 s |
| Informe enviado | La confirmación aparece y su visto se dibuja, solo si se envió con la pantalla abierta (`.just-sent`). | 0,20 s |

- **Nunca más de 0,2 s y nunca hace esperar**: la acción ya ocurrió cuando empieza el movimiento. Ni el pedal,
  ni el teclado, ni el guardado dependen de que termine.
- **Se apagan** si Windows tiene desactivadas las animaciones (`prefers-reduced-motion`): en CSS hay una regla
  general; lo que se anima desde código consulta `reducedMotion()`.
- Al abrir una pantalla no se mueve nada que ya estaba ahí, y cerrar una ventana es inmediato.
- Sin librerías: CSS con los tokens `--motion-*` en el bloque "Movimiento" de `base.css`, y `src/ui/motion.ts`
  para las listas de fotos (`animateList`).
- Nada de pantallas que se deslizan, elementos que pulsan, números que suben ni rebotes.
