# 0018. El correo lleva una firma al pie en HTML, armada al enviar

- **Estado:** Aceptada
- **Fecha:** 2026-12-24
- **Decide:** JuanDi (eligió "Firma al pie" entre tres opciones)
- **Issue:** #126

## Contexto
El correo con el informe salía en texto plano. JuanDi quería que se viera más profesional, sin exagerar.

## Decisión
- El mensaje sigue siendo el texto del ADR 0017. Al enviar, `composeMail` arma con él un HTML simple y le agrega
  la firma: logo, nombre, especialidad y contacto. No se guarda HTML en el perfil; todo lo escrito se escapa.
- El logo y los colores salen del diseño del PDF elegido y los datos, del perfil. Ninguna marca vive en el código.
- El correo lleva también la versión en texto, y el logo va dentro del mensaje (`cid:`), sin servidor.
- El logo se dibuja sobre el fondo para el que fue hecho (franja de color o blanco).
- Va activada por defecto; cada médico la puede quitar en Correo (`mail.signature: false`).
- Lo que el mensaje ya dice al final (el nombre, por ejemplo) no se repite.
- Las direcciones web escritas en el mensaje salen como enlaces. Por eso, sin firma, un mensaje con enlace
  también lleva HTML (JuanDi, 2026-12-24).
- Cada médico puede guardar un enlace para opiniones (`mail.reviewLink`): el correo lleva entonces el botón
  "Deje su opinión", antes de la despedida. Es texto sobre fondo de color, no una imagen, que muchos programas
  bloquean. El enlace es dato de la cuenta, nunca va en el código (JuanDi, 2026-12-24).

## Consecuencias
- Cada correo pesa un poco más por el logo (unos KB).
- Falta comprobar con envíos reales cómo lo muestran Gmail y Outlook.

## Alternativas descartadas
- Encabezado y pie de color: parece publicidad más que un correo de la médica.
- Logo en una dirección web: exige publicarlo, y muchos programas bloquean imágenes externas.
