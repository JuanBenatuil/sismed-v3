# 0006. Video desde el celular vía QR

- **Estado:** Propuesta
- **Fecha:** 2026-12-16
- **Decide:** JuanDi (pendiente)

## Contexto
A veces se adjunta un video (< 1 min) grabado con el celular. Al paciente le basta verlo; descarga opcional.

## Decisión propuesta
- El PC muestra un QR de la consulta; el celular abre la PWA en esa consulta y sube el video al Drive del médico.
- El correo incluye el link al video.
- Sin red: cola en el celular (subida con datos móviles cuando se pueda); a evaluar transferencia local
  PC–celular (WebRTC vía QR) y, como último recurso, USB manual.

## Consecuencias
- Milestone propio después del MVP. Requiere investigar WebRTC local sin servidor de señalización.

## Alternativas descartadas
- Ninguna aún.
