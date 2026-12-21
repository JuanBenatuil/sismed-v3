# Sincronización casi en vivo entre dos PCs (#75)

**Pedido (JuanDi, 2026-12-21):** con la misma cuenta abierta en dos computadores, lo que se hace en uno
(paciente nuevo, consulta, fotos, informe) debe aparecer en el otro, para empezar en un PC y seguir en el otro.

## Límite

Sin backend (AGENTS.md §5.5) no hay aviso "push" de Drive al navegador. Se consulta Drive seguido.
Resultado esperado: un cambio aparece en el otro PC en unos 10–15 s (sube ~1,5 s después de dejar de
escribir y el otro lo trae en la siguiente pasada).

## Cambios

1. **Frecuencia** (`src/ui/backup.tsx`): con la app a la vista, traer y subir cada 10 s; oculta o minimizada,
   cada 60 s (como antes). Al volver a la ventana (`focus` / `visibilitychange`), de inmediato.
   Costo: ~5 llamadas a Drive cada 10 s por PC, muy por debajo de la cuota de Google.
2. **Acceso**: el token de Google dura 1 h y solo se renueva con un clic. Antes solo se renovaba si había
   algo por subir; ahora también sin nada pendiente, porque hace falta para traer lo del otro PC.
   El primer clic en un botón tras volver al PC lo renueva (~1 s) y trae los cambios.
3. **Consulta abierta** (`ConsultaScreen.tsx`): si llega de otro PC una versión más nueva de la consulta que
   está en pantalla, el editor toma el texto, el examen y el motivo, salvo que aquí haya cambios sin
   guardar (entonces sigue la regla de ADR 0004: gana la más nueva y la otra queda como copia en Drive).
   Las fotos ya se recargaban solas.

## Fuera

- Edición simultánea en los dos PCs (tipo Google Docs): no se pidió y sin backend no es viable.

## Fotos (agregado tras la prueba de la mamá)

Las fotos nunca se borran, así que al traer una consulta se suman las de los dos PCs: si gana la versión
local, se bajan igual las fotos nuevas del otro PC; si gana la de la nube y aquí hay fotos que ella no
lista, la consulta se vuelve a subir con todas. Antes, una foto podía quedar solo en un PC si los dos
tocaban la misma consulta.

## Fotos en una consulta en curso (segunda prueba)

Con 17 fotos, `consulta.json` subía recién después de todas las fotos, una por una, así que el otro PC
no veía nada por más de un minuto. Ahora la bandeja sube primero pacientes y consultas, después las fotos
de a 4 en paralelo, y el otro PC las baja también de a 4 y va mostrando las que ya llegaron.
