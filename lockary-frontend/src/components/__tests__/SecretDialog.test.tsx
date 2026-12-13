import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SecretDialog from '../SecretDialog'
import { api } from '../../api/client'
import { makeCredential } from '../../testFixtures'

vi.mock('../../api/client', () => ({
  api: {
    revealSecret: vi.fn(),
  },
}))

const mockedApi = vi.mocked(api)

describe('SecretDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads the secret, shows the QR code and hides the password', async () => {
    mockedApi.revealSecret.mockResolvedValue({
      id: 1,
      password: 'StrongPass123!',
      qr_code: 'data:image/png;base64,abc',
      last_accessed_at: '2026-01-02T10:00:00Z',
    })

    render(
      <SecretDialog
        open
        credential={makeCredential()}
        onClose={vi.fn()}
      />,
    )

    expect(await screen.findByAltText('QR code with the password')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
    expect(mockedApi.revealSecret).toHaveBeenCalledWith(1)
  })

  it('toggles the password and copies it', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    const onCopied = vi.fn()
    mockedApi.revealSecret.mockResolvedValue({
      id: 1,
      password: 'StrongPass123!',
      qr_code: 'data:image/png;base64,abc',
      last_accessed_at: null,
    })

    render(
      <SecretDialog
        open
        credential={makeCredential()}
        onClose={vi.fn()}
        onCopied={onCopied}
      />,
    )

    await screen.findByAltText('QR code with the password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Copy password' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('StrongPass123!'))
    expect(onCopied).toHaveBeenCalledWith('Password copied to the clipboard.')
  })

  it('shows a load error', async () => {
    mockedApi.revealSecret.mockRejectedValue(new Error('The key is missing.'))

    render(<SecretDialog open credential={makeCredential()} onClose={vi.fn()} />)

    expect(await screen.findByText('The key is missing.')).toBeInTheDocument()
  })
})
