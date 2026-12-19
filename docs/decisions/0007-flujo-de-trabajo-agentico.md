# 0007. Flujo de trabajo: Issues + Milestones, ADRs y specs

- **Estado:** Aceptada
- **Fecha:** 2026-12-16
- **Decide:** JuanDi

## Contexto
El proyecto lo mantienen dos personas con varias IAs y muchos hilos de conversación. Se perdía el
contexto entre sesiones y el código anterior quedó a medias.

## Decisión
- Fuente de verdad del estado: **GitHub Issues + Milestones** (no ROADMAP.md).
- `AGENTS.md` con las reglas para cualquier IA; `CLAUDE.md` solo lo importa.
- `docs/VISION.md` (una página) y `docs/decisions/` (ADRs).
- Cambios chicos: issue → rama → PR. Features: brainstorming → spec → plan → implementación con tests → revisión → PR.
- Cada tarea deja su rastro (ver AGENTS.md §4). Hooks solo para reglas sin excepción (datos de pacientes, tests).
- Repo nuevo **público** `sismed-v3` (portafolio de JuanDi); los repos v1/v2 quedan como referencia. Al ser público, la regla de no subir datos de pacientes ni secretos es aún más crítica.

## Consecuencias
- Cualquier IA encuentra el estado fresco consultando issues y milestones.
- Requiere disciplina de cerrar/comentar issues; el template de PR lo recuerda.

## Alternativas descartadas
- Spec Kit / BMAD: demasiado pesados. OpenSpec: quizás para la unificación con CaptureMed.
- ROADMAP.md: se desactualiza y duplica lo que dicen los issues.
