# 0017. El formato del correo es texto con datos entre llaves, guardado en el perfil

- **Estado:** Aceptada (JuanDi probó la función y pidió publicarla, 2026-12-24)
- **Fecha:** 2026-12-24
- **Decide:** JuanDi
- **Issue:** #120

## Contexto
El asunto y el mensaje del correo estaban fijos en el código. JuanDi pidió poder editarlos sin perder el nombre
del paciente ni la fecha, y más adelante mandar un correo con diseño.

## Decisión
- `Profile.mail = { subject, message }`: dos textos planos donde cada dato va como `{clave}` (`{nombre}`,
  `{fecha}`…). Las claves son una lista cerrada en `src/domain/mail.ts`; otra cosa entre llaves es texto.
- El médico no ve las llaves: el editor (TipTap, ya usado en el ADR 0014) las muestra como fichas indivisibles.
- Sin `mail` en el perfil se usa el formato de la app.

## Consecuencias
- Sincroniza con el perfil, sin archivos nuevos en Drive. No hay HTML guardado.
- El correo con diseño podrá envolver este mismo texto al enviar; si necesita negritas o listas, se puede sumar
  el formato del ADR 0014 sin cambiar lo guardado.
- Un computador que aún tenga una versión anterior ignora `mail` y, si guarda el perfil, lo borra. Se resuelve
  al actualizarse la app sola.

## Saludo del paciente (#131)
- El dato `{saludo}` sale solo del primer nombre, con una lista local (`src/domain/salutation.ts`): "Estimada",
  "Estimado" o, si no está o sirve para ambos, "Estimado/a". No se pregunta ni se guarda en la ficha.
- Si sale mal, el médico lo corrige en el mensaje antes de enviar.
- En la v35 había botones para confirmarlo y un `salutation` en el paciente. JuanDi pidió quitar ese paso
  (2026-12-24); lo que se haya guardado ya no se lee.

## Alternativas descartadas
- Guardar HTML: riesgo de XSS y difícil de editar.
- Guardar el JSON del editor: ata los datos a TipTap.
