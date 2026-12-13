import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'

import CredentialTable from '../CredentialTable'
import { makeCredential, makePage } from '../../testFixtures'

function setup(props: Partial<ComponentProps<typeof CredentialTable>> = {}) {
  const page = makePage([
    makeCredential({ id: 7, target: { id: 3, kind: 'package', value: 'com.whatsapp' } }),
  ])
  const handlers = {
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onShow: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onAdd: vi.fn(),
  }
  render(
    <CredentialTable
      credentials={page.items}
      pagination={page.pagination}
      loading={false}
      filtersActive={false}
      page={1}
      pageSize={10}
      {...handlers}
      {...props}
    />,
  )
  return handlers
}

describe('CredentialTable', () => {
  it('shows target and identity but never a password', () => {
    setup()
    expect(screen.getByText('com.whatsapp')).toBeInTheDocument()
    expect(screen.getByText('me@example.com')).toBeInTheDocument()
    expect(screen.getByText('pkg')).toBeInTheDocument()
    expect(screen.queryByText(/password/i)).not.toBeInTheDocument()
  })

  it('calls the row actions', async () => {
    const user = userEvent.setup()
    const handlers = setup()

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    await user.click(screen.getByRole('button', { name: 'Edit credential' }))
    await user.click(screen.getByRole('button', { name: 'Delete credential' }))

    expect(handlers.onShow).toHaveBeenCalledTimes(1)
    expect(handlers.onEdit).toHaveBeenCalledTimes(1)
    expect(handlers.onDelete).toHaveBeenCalledTimes(1)
  })

  it('shows the empty state and links to add', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    setup({ credentials: [], pagination: makePage([]).pagination, onAdd })

    expect(screen.getByText('Your vault is empty. Add your first credential.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add credential' }))
    expect(onAdd).toHaveBeenCalled()
  })

  it('shows the filter empty state when filters are active', () => {
    setup({ credentials: [], pagination: makePage([]).pagination, filtersActive: true })
    expect(
      screen.getByText('No entry matches these filters. Try OR, or clear the filters.'),
    ).toBeInTheDocument()
  })

  it('shows a loader on the first load', () => {
    setup({ credentials: [], pagination: makePage([]).pagination, loading: true })
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('keeps the rows on screen while it reloads', () => {
    setup({ loading: true })

    expect(screen.getByText('com.whatsapp')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })
})
