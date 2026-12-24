# Decisiones de arquitectura (ADRs)

Cada decisión importante es un archivo corto `NNNN-titulo.md` (ver [`0000-plantilla.md`](0000-plantilla.md)).
Estados: **Propuesta** (falta OK de JuanDi) · **Aceptada** · **Reemplazada por NNNN**.
No se borran: si cambia la decisión, se escribe un ADR nuevo y el viejo se marca reemplazado.

| # | Decisión | Estado |
|---|---|---|
| [0001](0001-pwa-local-first.md) | PWA local-first con Vite + TypeScript + React | Aceptada |
| [0002](0002-identidad-y-perfiles.md) | Sin login propio: la cuenta es Google/Microsoft; perfiles sin PIN | Aceptada ("todos ven todo" reemplazado por 0012) |
| [0003](0003-almacenamiento-enchufable.md) | Almacenamiento enchufable (StoragePort) y arquitectura hexagonal | Aceptada |
| [0004](0004-offline-y-sincronizacion.md) | Offline sin bloqueo y cola de sincronización | Aceptada (cómo se trae de otros PCs: 0016) |
| [0005](0005-informe-pdf-y-correo.md) | Informe con plantilla, PDF en cliente, envío por correo del médico | Aceptada (detalles en Propuesta) |
| [0006](0006-video-desde-celular.md) | Video desde el celular vía QR | Aceptada |
| [0007](0007-flujo-de-trabajo-agentico.md) | Flujo de trabajo: Issues + Milestones, ADRs y specs | Aceptada |
| [0008](0008-ia-post-mvp.md) | IA dentro de la app solo después del MVP | Aceptada |
| [0009](0009-diseno-visual-navy.md) | Diseño visual "Navy" y guía `docs/DISENO.md` | Aceptada |
| [0010](0010-pdf-con-pdf-lib.md) | PDF del informe con pdf-lib | Aceptada |
| [0011](0011-publicar-en-github-pages.md) | Publicar la app instalable en GitHub Pages | Aceptada |
| [0012](0012-pacientes-por-perfil.md) | Cada perfil tiene sus propios pacientes | Aceptada |
| [0013](0013-importar-historial-pdf.md) | Importar historial: leer PDF con pdf.js y agrupar por RUN | Aceptada |
| [0014](0014-informe-con-formato.md) | Informe con formato: marcas mínimas en texto y editor TipTap, nunca HTML | Aceptada |
| [0015](0015-comprimir-videos.md) | Comprimir los videos en el dispositivo antes de subirlos (30 fps, 720p) | Aceptada |
| [0016](0016-sincronizar-comparando-la-lista.md) | Sincronizar comparando la lista completa; lo abierto va oculto | Aceptada (descartar: 0020) |
| [0017](0017-formato-del-correo.md) | El formato del correo es texto con datos entre llaves, guardado en el perfil | Aceptada |
| [0018](0018-correo-con-firma.md) | El correo lleva una firma al pie en HTML, armada al enviar | Aceptada |
| [0019](0019-seguimiento-de-informes.md) | Saber si el paciente respondió, con el permiso `gmail.metadata` y sin leer el texto | Aceptada (leer el texto: 0021) |
| [0020](0020-papelera-de-consultas.md) | Descartar manda a una papelera de 30 días; nunca se borran fotos que nadie vio | Aceptada |
| [0021](0021-leer-respuestas.md) | Leer en la app lo que respondió el paciente, con `gmail.readonly` opcional | Aceptada |
