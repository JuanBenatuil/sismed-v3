import { defineConfig } from 'vite';

// En GitHub Pages la app vive en /sismed-v3/poc-drive/; en local, en la raíz.
export default defineConfig({
  base: process.env.POC_BASE ?? '/',
  server: { port: 5173, strictPort: true },
});
