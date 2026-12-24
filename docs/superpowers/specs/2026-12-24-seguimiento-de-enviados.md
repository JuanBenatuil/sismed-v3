# Seguimiento de informes enviados (#125)

## Qué se quiere
Que la doctora sepa de un vistazo a qué pacientes les llegó el informe, sin revisar Gmail uno por uno.

## Cómo se ve
Sección **Enviados** en el menú, con los envíos de los últimos 30 días del perfil:
- **Por confirmar**: los que rebotaron primero, con "Corregir correo" (abre la consulta, donde se cambia la
  dirección y se reenvía). Después los demás, el último envío primero, con los días sin respuesta y "Marcar recibido".
- **Recibidos**: los que respondieron y los marcados a mano, que se pueden quitar.
- El nombre abre la consulta, y la flecha vuelve a Enviados.

## Reglas
- Respondió = hay un mensaje de otra persona en la conversación, posterior al último envío.
- Rebotó = hay un aviso de entrega fallida en la conversación del último envío.
- Al reenviar se empieza de nuevo. Contestar el correo anterior después del reenvío también cuenta.
- Lo ya respondido, rebotado o marcado no se vuelve a buscar.
- Se compara con la hora de Gmail, no con el reloj del computador.
- Si Gmail falla, el respaldo sigue igual y se reintenta solo.
- Sin internet o sin el permiso, la lista se ve igual y se marca a mano.

## Leer la respuesta (#139)
- En Recibidos, "Ver respuesta" junto a los que respondieron abre una ventana con lo que contestó, desde qué
  dirección y cuándo; si hay varias respuestas, la última primero.
- La primera vez explica el permiso y lo pide. Quien no lo da sigue con el seguimiento igual, y puede usar
  "Abrir en Gmail".
- Solo se baja el texto de las respuestas a ese informe, al apretar el botón. No se guarda en el equipo ni en Drive.
- Se muestra como texto, sin el informe citado debajo y cortado a 5.000 letras. Los adjuntos solo se cuentan.

## Fuera
Recordatorios automáticos al paciente.

Permisos y alternativas: [ADR 0019](../../decisions/0019-seguimiento-de-informes.md) y
[ADR 0021](../../decisions/0021-leer-respuestas.md).
