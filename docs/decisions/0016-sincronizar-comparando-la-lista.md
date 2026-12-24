# 0016. Sincronizar comparando la lista completa; lo abierto va oculto

- **Estado:** Aceptada. Descartar (punto 3): reemplazado por [0020](0020-papelera-de-consultas.md)
- **Fecha:** 2026-12-21
- **Decide:** JuanDi
- **Issue:** #95

## Contexto
Dos PCs con el mismo perfil mostraban consultas "Sin terminar" distintas. Cada PC preguntaba a Drive
"¿qué cambió desde la última vez?" con su propio reloj, y lo que se saltaba una vez no se corregía nunca.
Los PR #77 y #79 lo hicieron más rápido, no más confiable. Además, las consultas abiertas quedaban a la
vista en Drive, y JuanDi quiere ver ahí solo lo terminado.

## Decisión
1. **Abierta:** su ficha y sus fotos viven en la carpeta oculta de la app (`appDataFolder`). En cada pasada
   el PC compara la **lista completa** de abiertas con las suyas.
2. **Terminada:** el PDF, las fotos elegidas y los videos o adjuntos quedan en la carpeta visible del
   paciente, y una ficha liviana en la oculta para el historial. Lo temporal se borra **después** de
   confirmar en Drive que la ficha, el PDF y cada foto elegida están.
3. **Descartada:** queda una marca permanente (`descartada-<id>.json`). Manda sobre cualquier copia, salvo
   que la consulta se haya terminado en otro PC.
4. **Que algo falte en la nube nunca borra nada en el PC.** Solo borra una marca de descarte o una ficha
   terminada. Lo que está abierto aquí y no en la nube se vuelve a subir.
5. **Unión de versiones:** se compara con lo último compartido. Si cambió un solo lado, vale ese, sin mirar
   relojes. Si cambiaron los dos, gana la terminada y después la más nueva; la otra queda como copia
   visible, con aviso (ADR 0004).

| Archivo oculto | Qué es |
|---|---|
| `abierta-<consulta>.json` | Ficha de la consulta sin terminar |
| `foto-<consulta>_<foto>.jpg` | Sus fotos, mientras está sin terminar |
| `terminada-<consulta>.json` | Ficha liviana, con los ids de sus archivos visibles |
| `descartada-<consulta>.json` | Marca permanente |
| `paciente-<paciente>.json`, `perfiles.json` | Igual que antes |

## Consecuencias
- El PDF se ve en Drive desde que se entra al paso Envío (igual que antes); lo demás, al terminar.
- La carpeta oculta **no tiene papelera** y Google la borra si alguien desconecta SisMed desde Drive.
  Queda la copia de cada PC, que vuelve a subir lo abierto. Las terminadas conservan sus archivos visibles.
- Descartar no se podía deshacer; desde el ADR 0020 pasa por una papelera de 30 días.
- Consultas de la v23 o anteriores: las abiertas se traspasan solas y lo visible antiguo va a la papelera
  de Drive cuando lo oculto ya está completo. Las terminadas quedan como están (`consulta.json` visible).
- Los dos PCs deben usar la versión nueva: una anterior no ve las consultas abiertas nuevas.
- El mismo RUN registrado en dos PCs ya no deja consultas afuera: cada PC la muestra en su ficha.
- Costo: unas 4 consultas a Drive cada 10 s por PC. Cada 5 minutos, una revisión completa que incluye
  terminadas, pacientes y archivos antiguos.

## Alternativas descartadas
- Seguir con "qué cambió desde la última vez" y más margen: reduce el problema, no lo elimina.
- API de cambios de Drive: también es incremental; si se pierde un paso, se pierde el cambio.
- Un índice único compartido: dos PCs lo pisan a la vez.
