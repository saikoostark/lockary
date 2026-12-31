import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import CredentialFormDialog from '../CredentialFormDialog'
import { api } from '../../api/client'
import { makeCredential } from '../../testFixtures'

vi.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {},
  api: {
    generatePassword: vi.fn(),
    listAuthenticators: vi.fn(),
    createAuthenticator: vi.fn(),
    revealToken: vi.fn(),
  },
}))

const mockedApi = vi.mocked(api)

function setup(props: { credential?: ReturnType<typeof makeCredential> | null } = {}) {
  const onRequestSave = vi.fn().mockResolvedValue(undefined)
  const onClose = vi.fn()
  render(
    <CredentialFormDialog
      open
      credential={props.credential ?? null}
      onClose={onClose}
      onRequestSave={onRequestSave}
    />,
  )
  return { onRequestSave, onClose }
}

describe('CredentialFormDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.listAuthenticators.mockResolvedValue({ items: [] })
    mockedApi.createAuthenticator.mockImplementation(async (name: string) => ({
      id: 1,
      name,
    }))
  })

  it('requires target, identity and password before saving', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    expect(screen.getByText('A domain or package is required.')).toBeInTheDocument()
    expect(
      screen.getByText('Add at least one of email, username or phone.'),
    ).toBeInTheDocument()
    expect(screen.getByText('The password is required.')).toBeInTheDocument()
    expect(onRequestSave).not.toHaveBeenCalled()
  })

  it('applies the password rules on the page', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.type(screen.getByLabelText('Domain'), 'example.com')
    await user.type(screen.getByLabelText('Email'), 'me@example.com')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    expect(screen.getAllByText(/At least 12 characters/).length).toBeGreaterThan(0)
    expect(screen.getByText('One uppercase letter')).toBeInTheDocument()
    expect(onRequestSave).not.toHaveBeenCalled()
  })

  it('stops when the two passwords differ', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.type(screen.getByLabelText('Domain'), 'example.com')
    await user.type(screen.getByLabelText('Email'), 'me@example.com')
    await user.type(screen.getByLabelText('Password'), 'StrongPass123!')
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass124!')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument()
    expect(onRequestSave).not.toHaveBeenCalled()
  })

  it('sends a valid new credential', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.type(screen.getByLabelText('Domain'), 'github.com')
    await user.type(screen.getByLabelText('Email'), 'dev@example.com')
    await user.type(screen.getByLabelText('Password'), 'StrongPass123!')
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    await waitFor(() => expect(onRequestSave).toHaveBeenCalledTimes(1))
    expect(onRequestSave).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'domain',
        target: 'github.com',
        email: 'dev@example.com',
        password: 'StrongPass123!',
        password_confirm: 'StrongPass123!',
      }),
    )
  })

  it('generates a password from the API', async () => {
    const user = userEvent.setup()
    mockedApi.generatePassword.mockResolvedValue({
      password: 'GeneratedPass123!',
      policy: {
        min_length: 12,
        has_lowercase: true,
        has_uppercase: true,
        has_number: true,
        has_special: true,
      },
    })
    setup()

    await user.click(screen.getByRole('button', { name: 'Generate password' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Password')).toHaveValue('GeneratedPass123!'),
    )
    expect(screen.getByLabelText('Confirm password')).toHaveValue('GeneratedPass123!')
  })

  it('does not show the rules for a forbidden class', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.type(screen.getByLabelText('Domain'), 'example.com')
    await user.type(screen.getByLabelText('Email'), 'me@example.com')
    await user.type(screen.getByLabelText('Password'), 'StrongPass123!')
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: 'Advanced password rules' }))
    await user.click(screen.getByLabelText('Special characters (!@#…)'))
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    expect(screen.getAllByText('No special character').length).toBeGreaterThan(0)
    expect(onRequestSave).not.toHaveBeenCalled()
  })

  it('sends a recovery email and adds a new authenticator name', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.type(screen.getByLabelText('Domain'), 'github.com')
    await user.type(screen.getByLabelText('Email'), 'dev@example.com')
    await user.type(screen.getByLabelText('Recovery email (optional)'), 'backup@example.com')
    await user.type(screen.getByLabelText('Authenticator (optional)'), 'Authy')
    await user.click(screen.getByText('Add "Authy"'))
    await user.type(screen.getByLabelText('Password'), 'StrongPass123!')
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    await waitFor(() => expect(onRequestSave).toHaveBeenCalledTimes(1))
    expect(mockedApi.createAuthenticator).toHaveBeenCalledWith('Authy')
    expect(onRequestSave).toHaveBeenCalledWith(
      expect.objectContaining({
        recovery_email: 'backup@example.com',
        authenticator: 'Authy',
      }),
    )
  })

  it('selects an existing authenticator from a searchable list', async () => {
    const user = userEvent.setup()
    mockedApi.listAuthenticators.mockResolvedValue({
      items: [
        { id: 1, name: 'Authy' },
        { id: 2, name: 'Google Authenticator' },
      ],
    })
    const { onRequestSave } = setup()

    await waitFor(() => expect(mockedApi.listAuthenticators).toHaveBeenCalled())
    await user.type(screen.getByLabelText('Domain'), 'github.com')
    await user.type(screen.getByLabelText('Email'), 'dev@example.com')
    await user.type(screen.getByLabelText('Authenticator (optional)'), 'goog')
    await user.click(await screen.findByText('Google Authenticator'))
    await user.type(screen.getByLabelText('Password'), 'StrongPass123!')
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    await waitFor(() => expect(onRequestSave).toHaveBeenCalledTimes(1))
    expect(mockedApi.createAuthenticator).not.toHaveBeenCalled()
    expect(onRequestSave).toHaveBeenCalledWith(
      expect.objectContaining({ authenticator: 'Google Authenticator' }),
    )
  })

  it('fills the recovery email and authenticator when editing', () => {
    setup({
      credential: makeCredential({
        recovery_email: 'backup@example.com',
        authenticator: 'Authy',
      }),
    })

    expect(screen.getByLabelText('Recovery email (optional)')).toHaveValue('backup@example.com')
    expect(screen.getByLabelText('Authenticator (optional)')).toHaveValue('Authy')
  })

  it('requires a token string for each new token and sends the tokens', async () => {
    const user = userEvent.setup()
    const { onRequestSave } = setup()

    await user.type(screen.getByLabelText('Domain'), 'github.com')
    await user.type(screen.getByLabelText('Email'), 'dev@example.com')
    await user.type(screen.getByLabelText('Password'), 'StrongPass123!')
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: 'Add token' }))
    await user.type(screen.getByLabelText('Token label 1'), 'CI')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))
    expect(screen.getByText('The token string is required.')).toBeInTheDocument()
    expect(onRequestSave).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Token 1'), 'ghp_secret')
    await user.click(screen.getByRole('button', { name: 'Add token' }))
    await user.type(screen.getByLabelText('Token label 2'), 'Read')
    await user.type(screen.getByLabelText('Token 2'), 'ghp_read')
    await user.click(screen.getByRole('button', { name: 'Remove token 1' }))
    await user.click(screen.getByRole('button', { name: 'Add credential' }))

    await waitFor(() => expect(onRequestSave).toHaveBeenCalledTimes(1))
    expect(onRequestSave).toHaveBeenCalledWith(
      expect.objectContaining({
        tokens: [{ label: 'Read', token: 'ghp_read' }],
      }),
    )
  })

  it('shows saved tokens on edit, reveals one and deletes removed ones', async () => {
    const user = userEvent.setup()
    mockedApi.revealToken.mockResolvedValue({
      id: 5,
      label: 'CI',
      token: 'ghp_saved',
      credential_id: 1,
    })
    const credential = makeCredential({
      token_count: 1,
      tokens: [
        {
          id: 5,
          label: 'CI',
          has_token: true,
          created_at: '2026-01-01T10:00:00Z',
          updated_at: '2026-01-01T10:00:00Z',
        },
      ],
    })
    const { onRequestSave } = setup({ credential })

    expect(screen.getByLabelText('Token label 1')).toHaveValue('CI')
    await waitFor(() => expect(mockedApi.revealToken).toHaveBeenCalledWith(5))
    await waitFor(() => expect(screen.getByLabelText('Token 1')).toHaveValue('ghp_saved'))
    expect(screen.getByLabelText('Token 1')).toHaveAttribute('type', 'password')
    expect(screen.queryByRole('button', { name: 'Show saved token 1' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Show token 1' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Show token 1' }))
    expect(screen.getByLabelText('Token 1')).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Hide token 1' }))
    expect(screen.getByLabelText('Token 1')).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Remove token 1' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onRequestSave).toHaveBeenCalledTimes(1))
    expect(onRequestSave.mock.calls[0][0].tokens).toEqual([])
  })

  it('edits without a new password', async () => {
    const user = userEvent.setup()
    const credential = makeCredential()
    const { onRequestSave } = setup({ credential })

    expect(screen.getByLabelText('Domain')).toHaveValue('example.com')
    await user.clear(screen.getByLabelText('Username'))
    await user.type(screen.getByLabelText('Username'), 'new-user')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onRequestSave).toHaveBeenCalledTimes(1))
    const payload = onRequestSave.mock.calls[0][0]
    expect(payload.username).toBe('new-user')
    expect(payload).not.toHaveProperty('password')
  })
})
