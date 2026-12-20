# Visión de SisMed v3

> Una página. Si algo aquí cambia, se actualiza en el mismo PR que lo cambia.
> Última revisión: 2026-12-19.

## Para quién y para qué

Médicos otorrinolaringólogos (hoy dos, sin límite a futuro) que en cada consulta de nasofibroscopía:
buscan o registran al paciente por RUN, capturan fotos del endoscopio o la cámara, eligen las mejores,
escriben el informe con su plantilla y se lo envían al paciente en PDF por correo. A veces adjuntan un
video corto (< 1 min) grabado con el celular. Unos 15–20 pacientes al día por médico.

Solo el médico usa la app, y **es una app de computador**: todo el trabajo (pacientes, fotos, informe, envío) se
hace en el PC. El celular solo sirve para (1) subir fotos o videos grabados con él a la consulta abierta en el PC,
escaneando un QR, sin instalar nada en el celular, y (2) ver informes ya hechos directamente en la app de Drive.
No se diseña la app para usarla desde el celular.

## Principios

1. **Nunca bloquea, nunca pierde.** Sin internet todo sigue funcionando; se guarda en el equipo, se avisa
   claramente y se sube solo al volver la conexión.
2. **Cero costo y cero servidores.** Sin backend propio ni hosting pagado. La nube es la del médico (Drive).
3. **Simple de usar y de mantener.** La mantienen dos hermanos con ayuda de IA; mejor poco y sólido.
4. **Los datos son del médico.** Quedan en su cuenta, visibles en la app de Drive, sin depender de nosotros.

## Cómo funciona (MVP)

- **Cuenta:** el médico conecta su cuenta Google (más adelante también Microsoft) una vez por PC. Esa es la
  "cuenta"; no hay usuario/contraseña propios.
- **Perfiles tipo Netflix:** varios médicos comparten una cuenta (hoy comparten el mismo Google Workspace).
  Cada uno tiene su perfil, sin PIN, con **sus propios pacientes** (ADR 0012), sus carpetas y plantillas. Se sincronizan entre PCs.
- **Sin nube conectada:** funciona igual en local, con aviso "sin copia en la nube" y botón para vincular.
- **Informe:** plantilla editable por médico; PDF con membrete generado en el propio equipo.
- **Entrega:** correo desde la cuenta profesional del médico con el PDF adjunto (y link al video si hay).
  Sin internet, queda en bandeja de salida y se envía al reconectar.
- **Fotos:** el navegador ve el endoscopio/cámara como una cámara normal.
- **Equipos:** Windows (Mac deseable). Se instala como PWA.

## Después del MVP (en orden aproximado, cada uno es un milestone)

1. Fotos y videos desde el celular: escanear un QR en el PC y subirlos a esa consulta desde una página web
   simple en el navegador del celular (sin instalar nada).
2. Microsoft OneDrive como segundo almacenamiento.
3. Unificación con CaptureMed y migración de datos de versiones anteriores.
4. Frases predefinidas en las plantillas de informe.
5. **IA para informes** (asistente de redacción, "consulta automática"). Se revisa entera al terminar el MVP;
   siempre con revisión obligatoria del médico. Ver milestone "IA (post-MVP)".

## Fuera de alcance

Login propio, backend/servidor, servidor casero, Apple como proveedor, PIN por perfil, cifrado adicional
(la cuenta privada basta), pacientes compartidos entre médicos con permisos distintos.

## Contexto académico

JuanDi cursa IIC3585 Diseño Avanzado de Aplicaciones Web (PWA, offline, frameworks, renderizado); el
proyecto aprovecha y aplica esos contenidos.
