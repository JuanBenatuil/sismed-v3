import { mergeConfig, type Plugin } from 'vite'
import base from './vite.config.ts'

/** En el modo de prueba, "/" abre la demo y nunca la app real. */
const onlyDemo: Plugin = {
  name: 'solo-demo',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/(index\.html)?(\?|$)/.test(req.url))
        req.url = req.url.replace(/^\/(index\.html)?/, '/demo.html')
      next()
    })
  },
}

// Puerto propio: el navegador guarda los datos por puerto, así la prueba no ve los de la app real.
export default mergeConfig(base, {
  plugins: [onlyDemo],
  server: { port: 5180, strictPort: true },
})
