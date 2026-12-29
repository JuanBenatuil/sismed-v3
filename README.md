<h1><img src="public/icon-192.png" alt="" width="40" align="top"> SisMed</h1>

**La consulta de otorrino completa, desde las fotos del endoscopio hasta el informe en el correo del paciente.**
Funciona sin internet, no tiene servidor y los datos quedan en la cuenta Google del médico.

[Abrir la app](https://juanbenatuil.github.io/sismed-v3/) · [Cómo está hecha](#cómo-está-hecha) · [Probarla con datos inventados](#probarla)

![Pantalla de inicio: botón Nueva consulta, consultas sin terminar y terminadas](docs/capturas/inicio.png)

<sub>Todos los pacientes y médicos de las capturas son inventados, y las fotos son dibujos.</sub>

## Para qué sirve

Está pensada para una consulta de nasofibroscopía, con 15 a 20 pacientes al día:

1. **Registrar al paciente** por su RUN.
2. **Capturar las fotos** del endoscopio desde el computador (teclado o pedal).
3. **Elegir y ordenar** las que van al informe.
4. **Escribir el informe**, partiendo de una plantilla propia.
5. **Enviarlo en PDF** por correo, con un video si hace falta, y ver quién lo recibió.

### Elegir las fotos

El orden en que se hace clic es el orden en que salen en el informe.

![Selección de fotos con números de orden y rótulos](docs/capturas/elegir-fotos.png)

### Escribir el informe

![Editor del informe con las fotos elegidas al lado](docs/capturas/informe.png)

### Revisar y enviar

El PDF se arma en el mismo computador y sale desde el correo del médico.

![Vista previa del PDF junto al formulario de envío](docs/capturas/envio.png)

### Saber si llegó

![Lista de informes enviados: rebotados, sin respuesta y respondidos](docs/capturas/enviados.png)

Además tiene varios perfiles de médico en una misma cuenta, sincronización entre computadores,
video desde el celular escaneando un QR (sin instalar nada), importación de informes antiguos en PDF,
una papelera de 30 días y modo oscuro.

## Por qué la hice

Mis papás son médicos. Sus informes se armaban a mano, en Word y Google Docs, pegando las fotos
del examen. Quise que pudieran dedicar ese tiempo al paciente.

Partimos con mi hermano [Roberto](https://github.com/rbenatuilv) en 2024 con una app de escritorio.
En 2025 hicimos una segunda versión con un backend propio, que nos dejó una lección clara: con un
servidor gratis que se dormía, entrar podía quedarse "cargando" mucho rato. Esta tercera versión se
rehízo desde cero con la idea contraria: que todo funcione en el computador y que la nube sea solo el respaldo.

## Qué aprendí

- **Local primero cambia todo el diseño.** Guardar en el equipo y sincronizar después suena simple, hasta
  que dos computadores editan lo mismo o algo falta en la nube. La regla que quedó es que la ausencia de un
  dato en la nube [nunca borra nada local](docs/decisions/0016-sincronizar-comparando-la-lista.md).
- **No tener servidor también es una decisión.** Cuesta cero y los datos no pasan por nadie más, pero hay
  que convivir con permisos de Google que vencen cada hora y hacerlo sin molestar al médico.
- **Separar el dominio de la nube se paga solo.** Con puertos y adaptadores, las pruebas y el modo de
  demostración corren con una nube de mentira en memoria.
- **Los problemas de verdad aparecen en la consulta.** Varias de las mejoras salieron de ver a mi mamá usarla:
  un pedal que se desconectaba, fotos que quedaban semanas en espera, botones que no se entendían.
- **Programar con IA pide dejar las cosas por escrito.** Trabajé con agentes, y lo que los mantuvo
  consistentes fue lo mismo que ayuda a una persona nueva: [convenciones](AGENTS.md),
  [decisiones registradas](docs/decisions/README.md), pruebas y revisión.

## Cómo está hecha

| | |
|---|---|
| App | PWA instalable: React, TypeScript y Vite |
| Datos en el equipo | IndexedDB (Dexie) |
| Nube | Google Drive y Gmail, directo desde el navegador |
| Informe | Editor TipTap, PDF con pdf-lib |
| Arquitectura | Hexagonal: el dominio habla con puertos, no con Drive |
| Calidad | Más de 400 pruebas (Vitest y Testing Library); CI con lint, build y revisión de secretos |
| Publicación | GitHub Pages, automática |

```
src/
  domain/        entidades y reglas
  application/   casos de uso
  ports/         interfaces
  adapters/      IndexedDB, Google, cámara, PDF, video
  ui/            pantallas y componentes
```

## Probarla

Con Node 22 o superior:

```bash
npm install
npm run demo   # pacientes inventados, correo simulado y sin Google: http://localhost:5180
```

`npm run dev` abre la app en desarrollo, `npm test` corre las pruebas y `npm run lint` revisa el estilo.

## Más

[Visión](docs/VISION.md) · [Guía de diseño](docs/DISENO.md) · [Decisiones de arquitectura](docs/decisions/README.md) ·
[Versiones anteriores](docs/LEGADO.md) · [Guía para programar (personas e IA)](AGENTS.md)
