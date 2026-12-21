import '../ui/theme/tokens.css'
import './subir.css'
import { uploadInChunks } from '../adapters/google/resumable'
import { compressVideo } from '../adapters/video/compress'
import { formatSize } from '../domain/consultation'
import { sessionFromHash, MAX_BYTES } from './session'

/**
 * Página mínima del celular (#83, ADR 0006): se abre desde el QR del PC y sube UN archivo al
 * Drive del médico usando la sesión de subida que va en el enlace. Sin instalar nada ni iniciar sesión.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const pick = $<HTMLLabelElement>('pick')
const input = $<HTMLInputElement>('file')
const bar = $<HTMLProgressElement>('bar')
const status = $<HTMLParagraphElement>('status')
const lead = $<HTMLParagraphElement>('lead')

const url = sessionFromHash(location.hash)
// El enlace no debe quedar en el historial ni volver a usarse por error.
history.replaceState(null, '', location.pathname)

function show(text: string, kind: 'ok' | 'error' | '' = '') {
  status.textContent = text
  status.className = kind ? `phone__status phone__status--${kind}` : 'phone__status'
}

if (!url) {
  pick.hidden = true
  lead.textContent = 'Este enlace no sirve. Escanea de nuevo el código QR que muestra el computador.'
} else {
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    if (file.size > MAX_BYTES) return show('El video es demasiado grande. Graba uno más corto.', 'error')
    pick.hidden = true
    bar.hidden = false
    try {
      // Se comprime en el celular antes de subir: gasta menos datos y llega antes.
      show('Preparando el video para que pese menos… No cierres esta página.')
      bar.value = 0
      const { blob } = await compressVideo(file, (f) => {
        bar.value = Math.round(f * 100)
      })
      bar.value = 0
      show(`Subiendo ${formatSize(blob.size)}… No cierres esta página.`)
      await uploadInChunks(url, blob, (sent) => {
        bar.value = blob.size ? Math.round((sent / blob.size) * 100) : 100
      })
      bar.value = 100
      lead.textContent = 'Listo.'
      show('El video llegó al computador. Ya puedes cerrar esta página.', 'ok')
    } catch (e) {
      bar.hidden = true
      const expired = e instanceof Error && e.message.includes('venció')
      show(
        expired
          ? 'El enlace venció. Pide un código QR nuevo en el computador.'
          : 'No se pudo subir. Revisa la conexión y vuelve a escanear el código.',
        'error',
      )
    }
  })
}
