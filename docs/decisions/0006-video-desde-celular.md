# 0006. Video desde el celular vía QR

- **Estado:** Aceptada
- **Fecha:** 2026-12-16 (propuesta) · 2026-12-21 (aceptada, #83)
- **Decide:** JuanDi

## Contexto
A veces se adjunta un video (< 1 min) grabado con el celular. Al paciente le basta verlo; descarga opcional.
La app es de computador: el celular solo sirve para subir el video, sin instalar nada ni iniciar sesión.

## Decisión
- Va en el paso **Envío**, sección **Adjuntos** (flujo aprobado por JuanDi el 2026-12-21): "Subir video desde el
  celular" (lo principal) y "u otro archivo" desde el PC.
- Al apretarlo, el PC abre una **sesión de subida resumible de Google Drive** en la carpeta de la consulta y muestra
  un QR a pantalla completa. El QR lleva `subir.html#<URL de la sesión>`: la URL va después del `#`, así que no llega
  a ningún servidor, y **no lleva token**. Esa URL solo sirve para subir UN archivo a esa carpeta y vence en una semana.
- `subir.html` es una página mínima de la misma app (GitHub Pages): elige o graba el video y lo sube por trozos de
  8 MB, retomando si se corta la red. Solo acepta URLs de `https://www.googleapis.com/upload/drive/`.
- Mientras tanto el PC pregunta a Drive cada 1,5 s cuánto llegó y muestra el avance; al terminar, el archivo queda
  compartido como **"cualquiera con el enlace puede ver"** y se suma a la consulta (`attachments`).
- El correo lleva **enlaces** a los adjuntos al final del mensaje, nunca el archivo: Gmail no deja mandar archivos
  grandes desde el navegador (el envío por JSON acepta pocos MB).
- El QR se dibuja con la librería `qrcode`, cargada solo al abrir esa ventana.

## Consecuencias
- Adjuntar necesita internet en el PC (crear la sesión) y en el celular. Sin red se avisa y el resto de la consulta
  sigue funcionando. El correo igual espera en la bandeja de salida.
- Quien tenga el enlace de un adjunto puede verlo: es el enlace que se manda al paciente. "Quitar" lo saca de la
  consulta y manda el archivo a la papelera de Drive.
- Cerrar el QR, cambiar de paso o recargar la app no pierde el video: el PC sigue preguntando a Drive y lo adjunta
  cuando llega (#112, `src/ui/uploads.ts`). Un QR sin usar se olvida a las 24 horas. Enviar el correo antes avisa.
- Pendiente de verificar en la cuenta real: que Drive deje leer el avance (`Range`) desde el navegador. Si no deja,
  el PC muestra "Esperando el celular…" hasta que llega el video completo.

## Alternativas descartadas
- Transferencia local PC–celular por WebRTC: necesita un servidor de señalización (no hay backend).
- Iniciar sesión de Google en el celular: más pasos para el médico y tokens en otro equipo.
- Adjuntar el video al correo: supera el límite de Gmail.
