import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App from './App'
import { api } from './api/client'
import { makeCredential, makePage } from './testFixtures'

vi.mock('./api/client', () => ({
  ApiError: class ApiError extends Error {},
  api: {
    health: vi.fn(),
    listCredentials: vi.fn(),
    searchCredentials: vi.fn(),
    createCredential: vi.fn(),
    updateCredential: vi.fn(),
    deleteCredential: vi.fn(),
    revealSecret: vi.fn(),
    checkDuplicates: vi.fn(),
    generatePassword: vi.fn(),
    listAuthenticators: vi.fn(),
    createAuthenticator: vi.fn(),
  },
}))

const mockedApi = vi.mocked(api)

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    document.documentElement.classList.remove('dark')
    mockedApi.health.mockResolvedValue({ status: 'ok', key_available: true })
    mockedApi.listCredentials.mockResolvedValue(makePage([makeCredential()]))
    mockedApi.listAuthenticators.mockResolvedValue({ items: [] })
  })

  it('lists saved entries and counts them', async () => {
    render(<App />)

    expect(await screen.findByText('example.com')).toBeInTheDocument()
    expect(screen.getByText('1 saved')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Saved credentials' })).toBeInTheDocument()
  })

  it('switches between light and dark mode', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Toggle dark mode' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(window.localStorage.getItem('lockary-theme')).toBe('dark')

    await user.click(screen.getByRole('button', { name: 'Toggle dark mode' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('warns when the key file is missing', async () => {
    mockedApi.health.mockResolvedValue({ status: 'ok', key_available: false })
    render(<App />)

    expect(await screen.findByText(/No usable key file/)).toBeInTheDocument()
  })

  it('opens the add form from the header', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Add a credential')).toBeInTheDocument()
  })

  it('shows a load error', async () => {
    mockedApi.listCredentials.mockRejectedValue(new Error('The API is off.'))
    render(<App />)

    await waitFor(() =>
      expect(screen.getByText('The API is off.')).toBeInTheDocument(),
    )
  })
})
