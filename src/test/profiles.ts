import { newProfile } from '../domain/profile'
import { saveProfiles } from '../ui/profiles'

/** Deja un perfil ficticio activo en este equipo (para tests de pantallas). */
export function seedProfile(name = 'Dra. Ficticia') {
  const p = newProfile(name, { name: '', specialty: '', contact: '' })
  saveProfiles([p])
  localStorage.setItem('sismed.activeProfile', p.id)
  return p
}
