import { useEffect, useState } from 'react'
import { useStorage } from './storage'

/** URL temporal para mostrar la imagen de una foto guardada. Se libera al desmontar. */
export function usePhotoUrl(photoId: string): string | undefined {
  const store = useStorage()
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let alive = true
    let created: string | undefined
    store.getPhotoImage(photoId).then((blob) => {
      if (!alive || !blob) return
      created = URL.createObjectURL(blob)
      setUrl(created)
    })
    return () => {
      alive = false
      if (created) URL.revokeObjectURL(created)
    }
  }, [store, photoId])
  return url
}
