import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import DuplicateDialog from '../DuplicateDialog'
import { makeCredential } from '../../testFixtures'

function setup() {
  const onOpenExisting = vi.fn()
  const onSaveAnyway = vi.fn()
  const onClose = vi.fn()
  render(
    <DuplicateDialog
      open
      matches={[makeCredential({ id: 4, target: { id: 2, kind: 'domain', value: 'github.com' } })]}
      saving={false}
      onOpenExisting={onOpenExisting}
      onSaveAnyway={onSaveAnyway}
      onClose={onClose}
    />,
  )
  return { onOpenExisting, onSaveAnyway, onClose }
}

describe('DuplicateDialog', () => {
  it('lists the matching entry', () => {
    setup()
    expect(screen.getByText('github.com')).toBeInTheDocument()
    expect(screen.getByText('me@example.com')).toBeInTheDocument()
  })

  it('opens the existing entry', async () => {
    const user = userEvent.setup()
    const { onOpenExisting } = setup()

    await user.click(screen.getByText('github.com'))
    expect(onOpenExisting).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }))
  })

  it('saves a new entry anyway', async () => {
    const user = userEvent.setup()
    const { onSaveAnyway } = setup()

    await user.click(screen.getByRole('button', { name: 'Save as a new entry' }))
    expect(onSaveAnyway).toHaveBeenCalled()
  })

  it('can be cancelled', async () => {
    const user = userEvent.setup()
    const { onClose } = setup()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })
})
