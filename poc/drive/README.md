# PoC: Google Drive sin backend (issue #4)

Código desechable para medir, **no** es la base de `src/`. Usa solo datos ficticios.

Qué prueba:
1. **Conectar con Google** con Google Identity Services (modelo de token, sin servidor). Scopes `drive.file` + `drive.appdata`.
2. **Perfiles tipo Netflix** guardados en `perfiles.json` dentro de `appDataFolder` (oculto). Al guardar se lee, se mezcla y se escribe para no pisar perfiles creados en otro PC.
3. **Consulta de prueba**: se guarda primero en IndexedDB (cola) y luego se sube a `SisMed/<perfil>/<AAAA-MM>/<paciente RUN>/` con `informe.pdf`, `consulta.json` y la foto.
4. **Renovación del token**: todo queda en el registro (qué pidió, si hubo gesto del usuario, cuánto tardó, errores).

## Lo que ya sabemos por la documentación

- El access token dura ~1 h y **no hay refresh token** sin backend.
- Renovar = `requestAccessToken({ prompt: '', login_hint })`: abre un popup que se cierra solo si la sesión de Google sigue abierta en el navegador. Los navegadores bloquean popups que no vienen de un clic, así que la PoC renueva **al inicio del clic** de Guardar / Subir / Sincronizar.
- `drive.file` y `drive.appdata` son scopes **no sensibles**.

## Preparar Google Cloud (una vez)

1. [console.cloud.google.com](https://console.cloud.google.com) → proyecto "SisMed", con la cuenta del Workspace.
2. Activar **Google Drive API**.
3. Pantalla de consentimiento → tipo **Interno** (solo cuentas del Workspace, sin revisión de Google).
4. Credenciales → ID de cliente OAuth tipo **Aplicación web** con orígenes autorizados
   `http://localhost:5173` (y `http://localhost:5174`).
5. Pegar el Client ID en la pantalla de la PoC (o en `.env.local`, ver `.env.example`). El client **secret** no se usa ni se sube.

## Correr

```bash
cd poc/drive
npm install
npm run dev      # http://localhost:5173 (en el PC de JuanDi: npm run dev -- --port 5174 --strictPort)
npm test
```

Resultados: ver [`HALLAZGOS.md`](HALLAZGOS.md).

## Guion de prueba

1. PC 1: Conectar → crear 2 perfiles → guardar una consulta con foto → abrir el link de la carpeta.
2. Celular: abrir la app Google Drive y buscar `SisMed/…`. `perfiles.json` **no** debe verse.
3. PC 2 (u otro navegador): Conectar la misma cuenta → deben aparecer los perfiles.
4. Sin internet: guardar consulta → queda pendiente → volver la red → ¿sube sola?
5. "Simular token vencido" → Guardar: ¿parpadea una ventana o pide algo?
6. "Renovar SIN clic": ¿el navegador bloquea el popup?
7. Cerrar el navegador y volver al día siguiente: primer Guardar → ¿qué pasa?
8. Cerrar sesión de Google en el navegador → Guardar → ¿pide cuenta/contraseña?
9. "Copiar registro" y pegarlo en el issue #4.
