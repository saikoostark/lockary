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
