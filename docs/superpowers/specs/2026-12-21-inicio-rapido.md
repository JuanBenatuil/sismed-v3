# Inicio rápido de consulta (#64)

**Pedido (JuanDi, 2026-12-20):** una página principal donde se escribe el RUN y se empieza la consulta con el mínimo de pasos.
Prototipo aprobado: https://claude.ai/artifact/5bLHzdwCHTvCfNsqZNvH3g

## Decisiones
- Sección **Inicio**, primera del menú; la app abre siempre ahí después de elegir el perfil (JuanDi, 2026-12-21).
- El alta rápida pide nombre (obligatorio), **correo** (JuanDi, 2026-12-21), fecha de nacimiento y previsión. Teléfono y "Otra" previsión se completan en la ficha.
- Si el paciente tiene una consulta en curso, Enter la retoma (`openOrStartConsultation`); no se ofrece "empezar otra" para no duplicar.
- Solo se ven los pacientes del perfil activo (ADR 0012).

## Comportamiento del campo
| Lo escrito | Resultado | Enter |
|---|---|---|
| Nada | Pacientes recientes | — |
| RUN completo de un paciente | Se marca el paciente | Fotos |
| Parte del RUN o nombre | Coincidencias | Fotos si hay una sola |
| RUN válido que no existe | Alta rápida debajo | Pasa al nombre; Enter en el formulario guarda y va a Fotos |
| Dígito verificador malo | Aviso con el dígito esperado | — |

"Hoy" lista las consultas del día del perfil (hora, paciente, estado) y abre cada una.

## Fuera de alcance
Navegar la lista con flechas; mover pacientes entre perfiles.
