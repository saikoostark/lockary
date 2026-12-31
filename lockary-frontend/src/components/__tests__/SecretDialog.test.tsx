import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SecretDialog from '../SecretDialog'
import { api } from '../../api/client'
import { makeCredential } from '../../testFixtures'

vi.mock('../../api/client', () => ({
  api: {
    revealSecret: vi.fn(),
    fieldQr: vi.fn(),
  },
}))

const mockedApi = vi.mocked(api)

const revealData = {
  id: 1,
  password: 'StrongPass123!',
  qr_code: 'data:image/png;base64,abc',
  tokens: [],
  last_accessed_at: '2026-01-02T10:00:00Z',
}

describe('SecretDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads the secret, masks identity fields and shows no QR at first', async () => {
    mockedApi.revealSecret.mockResolvedValue(revealData)

    render(
      <SecretDialog
        open
        credential={makeCredential({
          email: 'me@example.com',
          username: 'johndoe',
          phone: '+15551234567',
          recovery_email: 'backup@example.com',
          authenticator: 'Authy',
        })}
        onClose={vi.fn()}
      />,
    )

    expect(await screen.findByLabelText('Password')).toHaveAttribute('type', 'password')
    expect(mockedApi.revealSecret).toHaveBeenCalledWith(1)
    expect(screen.getByLabelText('Email')).toHaveValue('m***e@ex*****.co*')
    expect(screen.getByLabelText('Username')).toHaveValue('jo***oe')
    expect(screen.getByLabelText('Phone')).toHaveValue('+15******567')
    expect(screen.getByLabelText('Recovery email')).toHaveValue('ba***up@ex*****.co*')
    expect(screen.getByLabelText('Authenticator')).toHaveValue('Authy')
    expect(screen.queryByAltText('QR code with the password')).not.toBeInTheDocument()
    expect(screen.queryByAltText('QR code with the email')).not.toBeInTheDocument()
    expect(
      screen.queryByAltText('QR code with the recovery email'),
    ).not.toBeInTheDocument()
    expect(mockedApi.fieldQr).not.toHaveBeenCalled()
  })

  it('toggles the password and copies it', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    const onCopied = vi.fn()
    mockedApi.revealSecret.mockResolvedValue(revealData)

    render(
      <SecretDialog
        open
        credential={makeCredential()}
        onClose={vi.fn()}
        onCopied={onCopied}
      />,
    )

    await screen.findByLabelText('Password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('Password')).toHaveValue('StrongPass123!')

    await user.click(screen.getByRole('button', { name: 'Copy password' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('StrongPass123!'))
    expect(onCopied).toHaveBeenCalledWith('Password copied to the clipboard.')
  })

  it('shows the password QR code from the reveal answer', async () => {
    const user = userEvent.setup()
    mockedApi.revealSecret.mockResolvedValue(revealData)

    render(<SecretDialog open credential={makeCredential()} onClose={vi.fn()} />)

    await screen.findByLabelText('Password')
    expect(screen.queryByAltText('QR code with the password')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show QR code for password' }))
    expect(screen.getByAltText('QR code with the password')).toBeInTheDocument()
    expect(mockedApi.fieldQr).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Hide QR code for password' }))
    expect(screen.queryByAltText('QR code with the password')).not.toBeInTheDocument()
  })

  it('shows, copies and makes a QR code for the email', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    const onCopied = vi.fn()
    mockedApi.revealSecret.mockResolvedValue(revealData)
    mockedApi.fieldQr.mockResolvedValue({
      field: 'email',
      qr_code: 'data:image/png;base64,email',
    })

    render(
      <SecretDialog
        open
        credential={makeCredential()}
        onClose={vi.fn()}
        onCopied={onCopied}
      />,
    )

    const email = await screen.findByLabelText('Email')
    expect(email).toHaveValue('m***e@ex*****.co*')

    await user.click(screen.getByRole('button', { name: 'Show email' }))
    expect(screen.getByLabelText('Email')).toHaveValue('me@example.com')

    await user.click(screen.getByRole('button', { name: 'Copy email' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('me@example.com'))
    expect(onCopied).toHaveBeenCalledWith('Email copied to the clipboard.')

    await user.click(screen.getByRole('button', { name: 'Show QR code for email' }))
    expect(await screen.findByAltText('QR code with the email')).toHaveAttribute(
      'src',
      'data:image/png;base64,email',
    )
    expect(mockedApi.fieldQr).toHaveBeenCalledWith(1, 'email')

    await user.click(screen.getByRole('button', { name: 'Hide QR code for email' }))
    expect(screen.queryByAltText('QR code with the email')).not.toBeInTheDocument()
  })

  it('shows, copies and makes a QR code for the recovery email', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    mockedApi.revealSecret.mockResolvedValue(revealData)
    mockedApi.fieldQr.mockResolvedValue({
      field: 'recovery_email',
      qr_code: 'data:image/png;base64,recovery',
    })

    render(
      <SecretDialog
        open
        credential={makeCredential({ recovery_email: 'backup@example.com' })}
        onClose={vi.fn()}
      />,
    )

    expect(await screen.findByLabelText('Recovery email')).toHaveValue(
      'ba***up@ex*****.co*',
    )
    await user.click(screen.getByRole('button', { name: 'Show recovery email' }))
    expect(screen.getByLabelText('Recovery email')).toHaveValue('backup@example.com')
    await user.click(screen.getByRole('button', { name: 'Copy recovery email' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('backup@example.com'))

    await user.click(
      screen.getByRole('button', { name: 'Show QR code for recovery email' }),
    )
    expect(await screen.findByAltText('QR code with the recovery email')).toHaveAttribute(
      'src',
      'data:image/png;base64,recovery',
    )
    expect(mockedApi.fieldQr).toHaveBeenCalledWith(1, 'recovery_email')
  })

  it('lists tokens under Tokens with label fallback, show, copy and QR', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    const onCopied = vi.fn()
    mockedApi.revealSecret.mockResolvedValue({
      ...revealData,
      tokens: [
        {
          id: 11,
          label: 'CI',
          token: 'ghp_secret',
          qr_code: 'data:image/png;base64,tok1',
        },
        {
          id: 12,
          label: '',
          token: 'ghp_nolabel',
          qr_code: 'data:image/png;base64,tok2',
        },
      ],
    })

    render(
      <SecretDialog
        open
        credential={makeCredential({ token_count: 2 })}
        onClose={vi.fn()}
        onCopied={onCopied}
      />,
    )

    expect(await screen.findByText('Tokens')).toBeInTheDocument()
    expect(screen.getByLabelText('CI')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('no-label')).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Show token CI' }))
    expect(screen.getByLabelText('CI')).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('CI')).toHaveValue('ghp_secret')

    await user.click(screen.getByRole('button', { name: 'Copy token CI' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ghp_secret'))
    expect(onCopied).toHaveBeenCalledWith('Token CI copied to the clipboard.')

    await user.click(screen.getByRole('button', { name: 'Show QR code for token CI' }))
    expect(await screen.findByAltText('QR code with token CI')).toHaveAttribute(
      'src',
      'data:image/png;base64,tok1',
    )
    await user.click(screen.getByRole('button', { name: 'Copy token no-label' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ghp_nolabel'))
    expect(mockedApi.fieldQr).not.toHaveBeenCalled()
  })

  it('shows a load error', async () => {
    mockedApi.revealSecret.mockRejectedValue(new Error('The key is missing.'))

    render(<SecretDialog open credential={makeCredential()} onClose={vi.fn()} />)

    expect(await screen.findByText('The key is missing.')).toBeInTheDocument()
  })
})
