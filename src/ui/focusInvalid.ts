/** Lleva el foco al primer campo con error. Llamar cuando el error ya se dibujó. */
export function focusInvalid(root: ParentNode | null = document) {
  root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}
