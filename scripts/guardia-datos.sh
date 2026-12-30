#!/usr/bin/env bash
# Guardia de datos de pacientes (AGENTS.md §5, issue #3).
# Falla si el repo tiene imágenes, PDFs, videos o bases de datos fuera de las carpetas permitidas.
# Permitidas: public/ (íconos de la app), src/test/fixtures/ (solo datos ficticios) y docs/capturas/
# (capturas del README, sacadas solo de `npm run demo`).
set -euo pipefail

ext='\.(png|jpe?g|gif|webp|heic|bmp|tiff?|pdf|mp4|mov|avi|webm|sqlite|db|csv|xlsx?)$'
allowed='^(public/|src/test/fixtures/|docs/capturas/[^/]+\.png$)'

bad=$(git ls-files | grep -iE "$ext" | grep -vE "$allowed" || true)
if [ -n "$bad" ]; then
  echo "Archivos que pueden contener datos de pacientes fuera de las carpetas permitidas:"
  echo "$bad"
  echo "Si es un recurso de la app, va en public/. Si es para tests, en src/test/fixtures/ y con datos ficticios."
  exit 1
fi
echo "Guardia de datos: OK"
