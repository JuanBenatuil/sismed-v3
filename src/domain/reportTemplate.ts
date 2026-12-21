/** Plantilla de informe de un médico (#35): nombre del examen y texto con formato (#68), sin HTML. */
export interface ReportTemplate {
  id: string
  /** Nombre del examen, ej. "Nasofibroscopía". Es el tipo de la consulta. */
  name: string
  text: string
}

export const TEMPLATE_LIMITS = { name: 40, text: 30_000, chars: 20_000, count: 20 } as const

export const DEFAULT_REPORT_TEMPLATE = `## Hallazgos
- **Fosas nasales:**
- **Rinofaringe:**
- **Laringe:**

## Conclusión
1.

## Indicaciones
1.`

export const DEFAULT_TEMPLATES: ReportTemplate[] = [
  { id: 'nasofibroscopia', name: 'Nasofibroscopía', text: DEFAULT_REPORT_TEMPLATE },
]

/** Limpia plantillas que vienen de afuera (equipo o Drive). Nunca deja la lista vacía. */
export function cleanTemplates(raw: unknown): ReportTemplate[] {
  const list = (Array.isArray(raw) ? raw : [])
    .filter((t) => typeof t?.id === 'string' && typeof t?.name === 'string')
    .map((t) => ({
      id: t.id as string,
      name: (t.name as string).replace(/\s+/g, ' ').trim().slice(0, TEMPLATE_LIMITS.name),
      text: typeof t.text === 'string' ? t.text.slice(0, TEMPLATE_LIMITS.text) : '',
    }))
    .filter((t) => t.name)
    .slice(0, TEMPLATE_LIMITS.count)
  return list.length ? list : DEFAULT_TEMPLATES
}
