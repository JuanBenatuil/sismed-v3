# 0011. Publicar la app instalable en GitHub Pages

- **Estado:** Aceptada
- **Fecha:** 2026-12-20
- **Decide:** JuanDi
- **Issue:** #2

## Contexto
Correr la app con el servidor de desarrollo (`npm run dev`) no sirve para los médicos: requiere
Node y se cae fácil. La PWA necesita HTTPS y una dirección fija para que Google acepte la conexión
(OAuth) y para poder instalarla. El repo es público y la regla es cero costo (VISION.md).

## Decisión
La app se publica en **GitHub Pages** (`https://juanbenatuil.github.io/sismed-v3/`) con el workflow
`.github/workflows/pages.yml`, que corre tests, construye y publica en cada cambio a `main`.
El médico la abre una vez y la instala ("Instalar SisMed"); desde ahí queda como programa con ícono y
ventana propia, y funciona sin internet. La página solo entrega el programa: pacientes y fotos nunca
pasan por ella (siguen en el equipo y en el Drive del médico).

Actualizaciones: el service worker se registra en modo `prompt`. La versión nueva se descarga en
segundo plano (se busca al abrir y cada hora) y la barra lateral muestra "Hay una versión nueva" con
un botón **Actualizar**; no se aplica sola, para no recargar en medio de una consulta. Abajo en la
barra lateral va el número de publicación (`v<N>`, el número de ejecución de `pages.yml`; `dev` en
desarrollo) para saber qué versión corre.

## Consecuencias
- Gratis, HTTPS y actualizaciones automáticas sin reinstalar.
- El origen `https://juanbenatuil.github.io` debe estar en los orígenes autorizados del cliente
  OAuth en Google Cloud.
- Pages debe estar activado en el repo (Settings → Pages → Source: GitHub Actions).
- Pendiente: prueba real sin internet con la app instalada (#25).

## Alternativas descartadas
- Instalador .exe con Tauri: aviso de "editor desconocido" sin certificado pagado, cada
  actualización hay que reinstalarla y el QR del celular se complica.
- Cloudflare Pages / Netlify / Vercel: gratis también, pero suman otra cuenta sin ventaja real.
