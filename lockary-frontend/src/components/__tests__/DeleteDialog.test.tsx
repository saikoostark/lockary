import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import DeleteDialog from '../DeleteDialog'
import { makeCredential } from '../../testFixtures'

function setup(onConfirm = vi.fn().mockResolvedValue(undefined)) {
  const onDeleted = vi.fn()
  const onClose = vi.fn()
  render(
    <DeleteDialog
      open
      credential={makeCredential()}
      onClose={onClose}
      onConfirm={onConfirm}
      onDeleted={onDeleted}
    />,
  )
  return { onConfirm, onDeleted, onClose }
}

describe('DeleteDialog', () => {
  it('shows the entry and asks for confirmation', () => {
    setup()
    expect(screen.getByText('example.com (me@example.com)')).toBeInTheDocument()
    expect(screen.getByText('This removes the saved password for good. You cannot undo it.')).toBeInTheDocument()
  })

  it('deletes and reports success', async () => {
    const user = userEvent.setup()
    const { onConfirm, onDeleted } = setup()

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledTimes(1)
  })

  it('shows the error when delete fails', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn().mockRejectedValue(new Error('The server is down.'))
    const { onDeleted } = setup(onConfirm)

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('The server is down.')).toBeInTheDocument()
    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('closes without deleting', async () => {
    const user = userEvent.setup()
    const { onConfirm, onClose } = setup()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
