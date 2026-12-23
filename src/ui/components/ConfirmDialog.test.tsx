import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

function Pantalla() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Terminar
      </button>
      <button type="button">Otro botón</button>
      {open && (
        <ConfirmDialog
          title="¿Terminar?"
          cancelLabel="Volver"
          confirmLabel="Sí"
          onCancel={() => setOpen(false)}
          onConfirm={() => setOpen(false)}
        >
          <p>Texto</p>
        </ConfirmDialog>
      )}
    </>
  )
}

it('el teclado se queda en la ventana y al cerrarla vuelve a donde estaba', async () => {
  const user = userEvent.setup()
  render(<Pantalla />)
  await user.click(screen.getByRole('button', { name: 'Terminar' }))
  const volver = screen.getByRole('button', { name: 'Volver' })
  expect(volver).toHaveFocus()
  await user.tab()
  expect(screen.getByRole('button', { name: 'Sí' })).toHaveFocus()
  await user.tab()
  expect(volver).toHaveFocus()
  await user.tab({ shift: true })
  expect(screen.getByRole('button', { name: 'Sí' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Terminar' })).toHaveFocus()
})
