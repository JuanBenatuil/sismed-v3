# 0021. Leer en la app lo que respondió el paciente, con `gmail.readonly` opcional

- **Estado:** Aceptada (JuanDi eligió "Leerla dentro de la app", 2026-12-24)
- **Fecha:** 2026-12-24
- **Decide:** JuanDi
- **Issue:** #139

## Contexto
Con el ADR 0019 la app sabe que respondieron, pero no qué. La respuesta puede ser un error o una duda, y hoy hay
que ir a Gmail a verla. `gmail.metadata` no entrega el texto.

## Decisión
- Permiso `gmail.readonly`, el más acotado que entrega el contenido desde una app web. Los hay menores, pero solo
  para complementos que corren dentro de Gmail.
- Es **opcional** y se pide aparte, la primera vez que se aprieta "Ver respuesta". Quien no lo da conserva
  `gmail.metadata` y el seguimiento sigue igual.
- El permiso deja leer todo el correo; la app no lo hace. Mira los encabezados de las conversaciones de sus
  informes y baja el texto solo de los mensajes que son respuesta, al apretar el botón.
- El texto no se guarda ni se sincroniza, y se muestra siempre como texto, nunca como HTML.
- Los dos permisos **no pueden ir en el mismo acceso**: con `gmail.metadata` presente, Gmail responde
  "Metadata scope doesn't allow format FULL". Con la lectura activada se pide `gmail.readonly` en su lugar y con
  `include_granted_scopes: false`, para que Google no sume lo aceptado antes.

## Consecuencias
- `gmail.readonly` es *restringido*, igual que `gmail.metadata`: sin verificación solo en modo Prueba o app Interna.
- Se acepta en cada computador.
- Sin internet no se puede leer la respuesta.

## Alternativas descartadas
- Solo un enlace a Gmail: no pide permisos, pero saca a la doctora de la app. Queda como salida secundaria.
