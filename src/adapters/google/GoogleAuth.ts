import type { AuthPort } from '../../ports/AuthPort'
import {
  connectedEmail,
  disconnect,
  invalidateToken,
  loadGis,
  onAuthChange,
  readingGranted,
  rememberEmail,
  requestToken,
  tokenOrThrow,
  trackingGranted,
  validToken,
} from './gis'
import { GmailMail } from './GmailMail'
import { GoogleDrive } from './GoogleDrive'

/** Cuenta Google con GIS: respaldo en `drive` y envío con `mail`. */
export class GoogleAuth implements AuthPort {
  drive = new GoogleDrive(tokenOrThrow, invalidateToken)
  mail = new GmailMail(tokenOrThrow, invalidateToken)

  email() {
    return connectedEmail()
  }
  hasToken() {
    return validToken() !== null
  }
  async prepare() {
    await loadGis()
  }
  ready() {
    return Boolean((window as unknown as { google?: { accounts?: unknown } }).google?.accounts)
  }
  async connect() {
    await requestToken('select_account')
    const email = await this.drive.email()
    rememberEmail(email)
    return email
  }
  async renew() {
    await requestToken('')
  }
  canTrack() {
    return trackingGranted()
  }
  async enableTracking() {
    await requestToken('', { tracking: true })
    return trackingGranted()
  }
  canRead() {
    return readingGranted()
  }
  async enableReading() {
    await requestToken('', { reading: true })
    return readingGranted()
  }
  disconnect() {
    disconnect()
  }
  onChange(fn: () => void) {
    return onAuthChange(fn)
  }
}
