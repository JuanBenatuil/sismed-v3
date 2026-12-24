# 0019. Saber si el paciente respondió, con el permiso `gmail.metadata` y sin leer el texto

- **Estado:** Aceptada (JuanDi eligió "Automático con Gmail", 2026-12-24)
- **Fecha:** 2026-12-24
- **Decide:** JuanDi
- **Issue:** #125

## Contexto
Hay pacientes que reclaman que nunca les llegó el informe. Hoy la doctora les pide que respondan el correo y
revisa a mano. `gmail.send` (ADR 0005) solo envía: no permite saber qué pasó después.

## Decisión
- Al enviar se guarda en la consulta el `threadId` que devuelve Gmail (`mailThreads`). Con la app abierta se lee
  esa conversación cada 5 minutos: si hay una respuesta, el informe llegó; si hay un rebote, no.
- Permiso `gmail.metadata`: remitente, asunto, fecha y encabezados. Gmail no entrega el texto con él.
- Es **opcional** y se pide aparte, con un botón en Enviados. Sin él todo lo demás funciona, y se marca a mano.
- El resultado (`delivery`) va en la consulta y se sincroniza como el resto, sin tocar `updatedAt`: no puede
  ganarle a lo que se escribió en otro PC.
- Las respuestas automáticas y los avisos de demora no cuentan. Un correo nuevo del paciente, fuera de la
  conversación, tampoco: podría decir justamente que no le llegó.

## Consecuencias
- `gmail.metadata` es un permiso *restringido*. En modo Prueba o con app Interna no exige verificación; si la app
  se abriera al público, sí.
- "Sin respuesta" no prueba que no llegó, y la pantalla lo dice.
- Los informes enviados con versiones anteriores no tienen `threadId`: solo se marcan a mano.
- Cuota: 40 unidades por conversación, de 6.000 por minuto. Se leen a lo más 50 por pasada.

## Alternativas descartadas
- `gmail.readonly`: también restringido, y además lee el contenido de todos los correos.
- Confirmación de lectura: no existe en Gmail personal, y quien recibe puede no enviarla.
- Píxel de seguimiento: necesita un servidor.
