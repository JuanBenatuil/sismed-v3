# 0005. Informe con plantilla, PDF en cliente, envío por correo del médico

- **Estado:** Aceptada en lo general; detalles marcados *(Propuesta)*
- **Fecha:** 2026-12-19
- **Decide:** JuanDi

## Contexto
El informe usa una plantilla editable con guía. Siempre se entrega al paciente un PDF por correo.
El correo profesional es Google Workspace (compartido entre los médicos).

## Decisión
- Plantilla editable por perfil (texto con estructura guiada). Frases predefinidas: después del MVP.
- PDF con membrete del médico generado **en el navegador** (sin servidor).
- Envío desde la cuenta Google del médico (Gmail API, scope `gmail.send`: solo enviar, no lee correos; el seguimiento opcional pide otro permiso, ver 0019) con el PDF adjunto y, si hay, link al video en Drive. Se pide junto con Drive al conectar la cuenta (#15). `gmail.send` es sensible: funciona en modo Prueba y con app Interna del Workspace (#26) sin verificación.
- Sin red, el correo queda en bandeja de salida y se envía al reconectar.
- Sin cifrado adicional: la cuenta privada basta. Cada paciente lo ve solo su médico (por orden de perfil, no por permisos).

## Consecuencias
- Hay que elegir librería de PDF en cliente (issue propio) y cuidar el HTML del editor (v2 tenía XSS por `dangerouslySetInnerHTML`). El formato del informe se resolvió sin HTML en el ADR 0014.

## Alternativas descartadas
- PDF en servidor con Puppeteer (prototipo v2): requiere backend.
