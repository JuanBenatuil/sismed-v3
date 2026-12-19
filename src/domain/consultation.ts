export type ConsultationStatus = 'borrador' | 'terminada' | 'enviada'

/** Una consulta = un registro (y a futuro un archivo JSON en la nube, ADR 0003). */
export interface Consultation {
  id: string
  patientId: string
  /** AAAA-MM-DD */
  date: string
  kind: string
  status: ConsultationStatus
  createdAt: string
  updatedAt: string
}
