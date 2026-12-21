# 0015. Comprimir los videos en el dispositivo antes de subirlos

- **Estado:** Aceptada
- **Fecha:** 2026-12-21
- **Decide:** JuanDi (pidió bajar a 30 fps y comprimir un poco, sin perder lo necesario para verlo)

## Contexto
Un video de un minuto del celular pesa 100-200 MB (ADR 0006). Subirlo a Drive, sobre todo con datos
móviles, es lento y caro. Al paciente le basta con verlo bien en pantalla.

## Decisión
- Se comprime **en el dispositivo que lo sube** (el celular por QR y el archivo elegido en el PC)
  con WebCodecs, usando la librería `mediabunny` (carga diferida, solo cuando hay un video).
- Perfil (`src/adapters/video/compress.ts`): H.264 en MP4, 30 fps, máximo 720p (nunca se agranda),
  2,5 Mbps ≈ 19 MB por minuto.
- Videos de menos de 8 MB, navegadores sin WebCodecs, errores o un resultado que no pesa menos:
  se sube el original. La compresión jamás bloquea ni pierde el video.
- Sin backend (regla 5): todo ocurre en el navegador.

## Consecuencias
- Hay que esperar a "Preparando…" antes de que empiece la subida (más lento que 1 minuto de video en
  equipos lentos; la barra muestra el avance).
- El perfil es una constante; si hace falta más o menos calidad se cambia ahí.
