import type { AuthPort } from '../ports/AuthPort'

/** Cuenta falsa: conecta y renueva al instante. */
export function fakeAuth() {
  const a = {
    mail: null as string | null,
    token: false,
    renewals: 0,
    tracking: false,
    reading: false,
    email: () => a.mail,
    hasToken: () => a.token,
    prepare: async () => {},
    ready: () => true,
    connect: async () => {
      a.token = true
      a.mail = 'cuenta@ejemplo.cl'
      return a.mail
    },
    renew: async () => {
      a.renewals++
      a.token = true
    },
    canTrack: () => a.tracking,
    enableTracking: async () => (a.tracking = true),
    canRead: () => a.reading,
    enableReading: async () => (a.reading = true),
    disconnect: () => {
      a.mail = null
      a.token = false
    },
    onChange: () => () => {},
  }
  return a satisfies AuthPort
}
