import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { cleanLetterhead, EMPTY_LETTERHEAD, type Letterhead } from '../domain/letterhead'
import { cleanMail, type MailFormat } from '../domain/mail'
import { cleanDesigns, type PdfDesign } from '../domain/pdfDesign'
import { cleanTemplates, type ReportTemplate } from '../domain/reportTemplate'
import {
  cleanProfileName,
  isValidSignature,
  newProfile,
  parseProfiles,
  type Profile,
} from '../domain/profile'
import { useBackup } from './backup'

/** Se emite cuando llegan perfiles desde la nube. */
export const PROFILES_EVENT = 'sismed:profiles'

// Perfiles en este equipo (#9). Con cuenta conectada se unen con perfiles.json en Drive.
const KEY = 'sismed.profiles'
const ACTIVE = 'sismed.activeProfile'
/** Membrete guardado antes de que existieran los perfiles: se usa para crear el primero. */
const OLD_LETTERHEAD = 'sismed.letterhead'

export function loadProfiles(): Profile[] {
  try {
    const list = parseProfiles(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
    if (list.length) return list
    const old = cleanLetterhead(JSON.parse(localStorage.getItem(OLD_LETTERHEAD) ?? '{}'))
    if (!old.name) return []
    const first = newProfile(old.name, old)
    saveProfiles([first])
    localStorage.setItem(ACTIVE, first.id)
    return [first]
  } catch {
    return []
  }
}

export function saveProfiles(list: Profile[]) {
  localStorage.setItem(KEY, JSON.stringify(list))
}

type Ctx = {
  profiles: Profile[]
  active?: Profile
  choose: (id: string | undefined) => void
  add: (name: string) => Profile
  update: (
    id: string,
    changes: {
      name?: string
      letterhead?: Letterhead
      templates?: ReportTemplate[]
      designs?: PdfDesign[]
      designId?: string
      /** Imagen de la firma; null la quita. */
      signature?: string | null
      /** Formato del correo (#120). El de la app no se guarda. */
      mail?: MailFormat
    },
  ) => void
}

const ProfilesContext = createContext<Ctx | null>(null)

export function ProfilesProvider({ children }: { children: ReactNode }) {
  const [profiles, setProfiles] = useState(loadProfiles)
  const [activeId, setActiveId] = useState(() => localStorage.getItem(ACTIVE) ?? undefined)

  const backup = useBackup()
  const commit = useCallback(
    (next: Profile[]) => {
      saveProfiles(next)
      setProfiles(next)
      backup?.schedule()
    },
    [backup],
  )
  useEffect(() => {
    const reload = () => setProfiles(loadProfiles())
    window.addEventListener(PROFILES_EVENT, reload)
    return () => window.removeEventListener(PROFILES_EVENT, reload)
  }, [])

  const value = useMemo<Ctx>(
    () => ({
      profiles,
      active: profiles.find((p) => p.id === activeId),
      choose: (id) => {
        if (id) localStorage.setItem(ACTIVE, id)
        else localStorage.removeItem(ACTIVE)
        setActiveId(id)
      },
      add: (name) => {
        const p = newProfile(name, { ...EMPTY_LETTERHEAD, name: cleanProfileName(name) })
        commit([...loadProfiles(), p])
        return p
      },
      update: (id, changes) => {
        const now = new Date().toISOString()
        commit(
          loadProfiles().map((p) =>
            p.id === id
              ? {
                  ...withoutSignature(p, changes.signature),
                  ...(changes.name !== undefined ? { name: cleanProfileName(changes.name) } : {}),
                  ...(changes.letterhead ? { letterhead: cleanLetterhead(changes.letterhead) } : {}),
                  ...(changes.templates ? { templates: cleanTemplates(changes.templates) } : {}),
                  ...(changes.designs ? { designs: cleanDesigns(changes.designs) } : {}),
                  ...(changes.designId !== undefined ? { designId: changes.designId } : {}),
                  ...(changes.signature && isValidSignature(changes.signature)
                    ? { signature: changes.signature }
                    : {}),
                  ...(changes.mail ? { mail: cleanMail(changes.mail) } : {}),
                  updatedAt: now,
                }
              : p,
          ),
        )
      },
    }),
    [profiles, activeId, commit],
  )
  return <ProfilesContext.Provider value={value}>{children}</ProfilesContext.Provider>
}

/** Quita la firma si se pide (null); si no, deja el perfil igual. */
function withoutSignature(p: Profile, signature: string | null | undefined): Profile {
  if (signature !== null) return p
  const { signature: _old, ...rest } = p
  return rest
}

export function useProfiles(): Ctx {
  const ctx = useContext(ProfilesContext)
  if (!ctx) throw new Error('Falta <ProfilesProvider>')
  return ctx
}
