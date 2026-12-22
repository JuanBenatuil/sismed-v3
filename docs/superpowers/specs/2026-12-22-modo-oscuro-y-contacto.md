# Modo oscuro y contacto del médico (#99)

- **Contacto:** `Letterhead` gana `address`, `phone` y `email`. `contact` se sigue guardando, armado a partir
  de los tres, así el PDF no cambia y los equipos con la versión anterior siguen leyendo el pie.
  Un perfil antiguo se reparte al leerlo: lo que no es claramente correo o teléfono queda en dirección.
- **Modo oscuro:** tokens redefinidos en `:root[data-theme='dark']`; preferencia en `localStorage`
  (`sismed.theme`), por computador y no por perfil. Por defecto claro. PDF y QR siempre en claro.
