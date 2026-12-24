/** Cuenta de nube conectada en este PC (ADR 0002). */
export interface AuthPort {
  /** Correo de la cuenta conectada, o null. */
  email(): string | null
  /** Hay un token vigente (no hace falta clic). */
  hasToken(): boolean
  /** Deja listo lo necesario para pedir acceso dentro de un clic (carga scripts). */
  prepare(): Promise<void>
  /** Listo para pedir acceso sin esperar (si no, el navegador bloquea la ventanita). */
  ready(): boolean
  /** Conecta una cuenta. Llamar dentro de un clic. Devuelve el correo. */
  connect(): Promise<string>
  /** Renueva el acceso (ventanita de ~1 s). Llamar dentro de un clic. */
  renew(): Promise<void>
  /** El médico dio el permiso para saber si respondieron sus correos (ADR 0019). */
  canTrack(): boolean
  /** Pide ese permiso. Llamar dentro de un clic. Devuelve si lo dio. */
  enableTracking(): Promise<boolean>
  /** El médico dio el permiso para leer en la app lo que contestaron (ADR 0021). */
  canRead(): boolean
  /** Pide ese permiso. Llamar dentro de un clic. Si no lo da, el seguimiento sigue igual. */
  enableReading(): Promise<boolean>
  disconnect(): void
  onChange(fn: () => void): () => void
}
