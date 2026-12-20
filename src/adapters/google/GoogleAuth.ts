import type { AuthPort } from '../../ports/AuthPort'
import {
  connectedEmail,
  disconnect,
  invalidateToken,
  loadGis,
  onAuthChange,
  rememberEmail,
  requestToken,
  tokenOrThrow,
  validToken,
} from './gis'
import { GoogleDrive } from './GoogleDrive'

/** Cuenta Google con GIS. La nube que usa es `drive`. */
export class GoogleAuth implements AuthPort {
  drive = new GoogleDrive(tokenOrThrow, invalidateToken)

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
  disconnect() {
    disconnect()
  }
  onChange(fn: () => void) {
    return onAuthChange(fn)
  }
}
