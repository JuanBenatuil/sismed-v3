# Correo del informe editable (#120)

## Qué se quiere
Que cada médico escriba a su manera el asunto y el mensaje con que se envía el informe, y que el nombre del
paciente, la fecha y otros datos se sigan poniendo solos en cada envío.

## Cómo se ve
- **Ajustes → Correo del informe → "Editar correo"** abre el editor a pantalla completa, igual que el del
  diseño del PDF: a la izquierda asunto, mensaje y los botones de datos; a la derecha, cómo le llega al
  paciente, con datos inventados.
- Un **dato automático** es una ficha dentro del texto ("Primer nombre"). Se agrega con un botón donde está el
  cursor y se borra entera: no se puede dejar a medio escribir.
- En **Envío** el asunto queda a la vista, sobre el mensaje. Los dos llegan llenos según el formato y se pueden
  cambiar para ese envío, sin tocar el formato.

## Datos disponibles
| Grupo | Datos |
|---|---|
| Paciente | Primer nombre, Nombre completo, RUN |
| Consulta | Examen, Fecha (24 dic 2026), Fecha completa (24 de diciembre de 2026), Motivo |
| Médico | Nombre, Especialidad, Dirección, Teléfono, Correo (los de su perfil) |

## Reglas
- Sin editar nada, el correo sale igual que hoy.
- "Examen" va con minúscula en medio de una frase del mensaje ("su nasofibroscopía"), salvo siglas; en el
  asunto y al comenzar una frase va como está escrito en la plantilla del examen.
- Si un dato está vacío y su línea es solo un rótulo ("Teléfono: …"), la línea se omite. En una frase, se quita
  solo el dato. El editor avisa qué datos usados faltan en el perfil.
- Si el correo no lleva el nombre del paciente o la fecha, el editor lo avisa, pero deja guardar.
- Asunto y mensaje no pueden quedar vacíos. Máximos: asunto 150, mensaje 2000 caracteres visibles.
- "Volver al original" repone el formato de la app. Mientras el formato sea ese, no se guarda nada en el perfil,
  así una mejora futura del formato de la app le llega a quien no lo cambió.
- Con cambios sin guardar se pregunta antes de salir (`useUnsaved`) y el borrador queda en el equipo.
- Los enlaces a videos siguen agregándose al final del mensaje.

## Dónde se guarda
En el perfil (`Profile.mail`), que ya se sincroniza por Drive: vale en todos los computadores del médico. El
formato del texto está en el [ADR 0017](../../decisions/0017-formato-del-correo.md).

## Alternativas
1. **Fichas dentro del texto, en una pantalla con vista previa (elegida).** No se rompen y se ve el resultado.
2. Cuadros de texto comunes con `{nombre}` escrito a mano: más simple de hacer, pero basta borrar una llave para
   que al paciente le llegue "Hola {nombre:".
3. Campos sueltos (saludo, cuerpo, despedida): a prueba de errores, pero no deja mover ni quitar los datos.

## Fuera de esta etapa
El correo con diseño (logo, colores). Lo escrito aquí será el contenido de ese diseño: el texto y los datos no
cambian, solo cómo se dibujan al enviar.
