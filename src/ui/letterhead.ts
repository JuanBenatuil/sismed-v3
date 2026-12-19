import { cleanLetterhead, EMPTY_LETTERHEAD, type Letterhead } from '../domain/letterhead'

// Mientras no existan perfiles (#9), el membrete vive en este equipo.
const KEY = 'sismed.letterhead'

export function loadLetterhead(): Letterhead {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? cleanLetterhead(JSON.parse(raw)) : EMPTY_LETTERHEAD
  } catch {
    return EMPTY_LETTERHEAD
  }
}

export function saveLetterhead(value: Letterhead): Letterhead {
  const clean = cleanLetterhead(value)
  localStorage.setItem(KEY, JSON.stringify(clean))
  return clean
}
