import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// Número de publicación: el de la ejecución de pages.yml en GitHub; "dev" en el equipo de desarrollo.
const version = process.env.GITHUB_RUN_NUMBER ? `v${process.env.GITHUB_RUN_NUMBER}` : 'dev'

// 5173 lo usa SisMed v2 en el PC de desarrollo; v3 corre en 5174.
export default defineConfig({
  base: process.env.SISMED_BASE ?? '/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      // 'prompt': la versión nueva se descarga en segundo plano, se avisa en la barra lateral y se
      // aplica solo cuando el médico pulsa "Actualizar", nunca en medio de una consulta (ADR 0011).
      registerType: 'prompt',
      includeAssets: ['favicon.png'],
      workbox: {
        // El lector de PDF (importar historial, #62) es un .mjs de ~1,3 MB: también debe andar sin internet.
        globPatterns: ['**/*.{js,mjs,css,html}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      manifest: {
        name: 'SisMed',
        short_name: 'SisMed',
        description: 'Registro de consultas, fotos e informes para otorrinolaringología.',
        lang: 'es-CL',
        theme_color: '#12436B',
        background_color: '#EEF2F6',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // Dos páginas: la app y la página mínima del celular para subir videos (#83).
  build: { rollupOptions: { input: { main: 'index.html', subir: 'subir.html' } } },
  server: { port: 5174, strictPort: true },
  preview: { port: 5174, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
