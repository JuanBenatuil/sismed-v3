# Importar historial de informes PDF (#62)

## Qué
Traer a SisMed los informes antiguos (PDF) de una carpeta del computador, sin depender de cómo esté ordenada.

## Flujo
1. Ajustes → "Informes antiguos" → **Importar historial** → Elegir carpeta.
2. La app lee cada PDF (barra de avance, se puede detener).
3. **Revisión** (cabe en la pantalla; cada lista se desplaza dentro de su panel):
   - *Pacientes*: uno por RUN, con cantidad de informes y rango de fechas. Nuevo (nombre editable) o "Ya registrado".
   - *Por revisar*: sin texto, sin RUN, con varios RUN o que no se pudo abrir. "Ver PDF" y un campo RUN
     (si es un RUN nuevo, pide el nombre). Lo que no se asigna no se importa.
   - Pie: informes a importar, ya importados (se omiten), sin asignar, archivos que no son PDF.
4. **Importar N informes** → se guardan en el equipo y se suben a la nube solos.
5. En la ficha del paciente la consulta dice "Importada"; al abrirla se ve el PDF original.

## Reglas
- Nunca se adivina; nunca se tocan los originales; datos en el perfil activo (ADR 0012).
- Repetidos (misma huella SHA-256) no se importan dos veces.
- Detalles técnicos y límites: ADR 0013.
