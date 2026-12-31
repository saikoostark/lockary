import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'

import GroupedCredentialTable from '../GroupedCredentialTable'
import { makeCredential, makeGroupPage, makeTargetGroup } from '../../testFixtures'
import type { Credential, TargetGroup } from '../../types'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup(props: Partial<ComponentProps<typeof GroupedCredentialTable>> = {}) {
  const groupPage = makeGroupPage([
    makeTargetGroup({
      target: { id: 3, kind: 'package', value: 'com.whatsapp' },
      credential_count: 2,
    }),
  ])
  const handlers = {
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    onShow: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onAdd: vi.fn(),
    loadTargetCredentials: vi.fn().mockResolvedValue([makeCredential()]),
  }
  render(
    <GroupedCredentialTable
      groups={groupPage.groups}
      pagination={groupPage.pagination}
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

describe('GroupedCredentialTable', () => {
  it('shows targets with counts and loads credentials only when one opens', async () => {
    const user = userEvent.setup()
    const pending = deferred<Credential[]>()
    const loadTargetCredentials = vi.fn(() => pending.promise)
    setup({ loadTargetCredentials })

    expect(screen.getByText('com.whatsapp')).toBeInTheDocument()
    expect(screen.getByText('2 entries')).toBeInTheDocument()
    expect(screen.getByText('pkg')).toBeInTheDocument()
    expect(loadTargetCredentials).not.toHaveBeenCalled()
    expect(screen.queryByText('m***e@ex*****.co*')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand com.whatsapp' }))
    expect(loadTargetCredentials).toHaveBeenCalledWith(3)
    expect(
      screen.getByRole('status', { name: 'Loading credentials for com.whatsapp' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('m***e@ex*****.co*')).not.toBeInTheDocument()

    pending.resolve([
      makeCredential({ id: 7, target: { id: 3, kind: 'package', value: 'com.whatsapp' } }),
    ])
    expect(await screen.findByText('m***e@ex*****.co*')).toBeInTheDocument()
    expect(
      screen.getByRole('table', { name: 'Credentials for com.whatsapp' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('status', { name: 'Loading credentials for com.whatsapp' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('me@example.com')).not.toBeInTheDocument()
  })

  it('keeps loaded credentials when the target folds and opens again', async () => {
    const user = userEvent.setup()
    const loadTargetCredentials = vi.fn().mockResolvedValue([makeCredential()])
    setup({ loadTargetCredentials })

    await user.click(screen.getByRole('button', { name: 'Expand com.whatsapp' }))
    expect(await screen.findByText('m***e@ex*****.co*')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Collapse com.whatsapp' }))
    expect(screen.queryByText('m***e@ex*****.co*')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand com.whatsapp' }))
    expect(await screen.findByText('m***e@ex*****.co*')).toBeInTheDocument()
    expect(loadTargetCredentials).toHaveBeenCalledTimes(1)
  })

  it('opens and closes a target when the whole row is clicked', async () => {
    const user = userEvent.setup()
    const loadTargetCredentials = vi.fn().mockResolvedValue([makeCredential()])
    setup({ loadTargetCredentials })

    await user.click(screen.getByText('com.whatsapp'))
    expect(loadTargetCredentials).toHaveBeenCalledWith(3)
    expect(await screen.findByText('m***e@ex*****.co*')).toBeInTheDocument()

    await user.click(screen.getByText('2 entries'))
    expect(screen.queryByText('m***e@ex*****.co*')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Expand com.whatsapp' }))
    expect(await screen.findByText('m***e@ex*****.co*')).toBeInTheDocument()
    expect(loadTargetCredentials).toHaveBeenCalledTimes(1)
  })

  it('calls the row actions on an expanded credential', async () => {
    const user = userEvent.setup()
    const credential = makeCredential()
    const handlers = setup({
      loadTargetCredentials: vi.fn().mockResolvedValue([credential]),
    })

    await user.click(screen.getByRole('button', { name: 'Expand com.whatsapp' }))
    await screen.findByText('m***e@ex*****.co*')

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    await user.click(screen.getByRole('button', { name: 'Edit credential' }))
    await user.click(screen.getByRole('button', { name: 'Delete credential' }))

    expect(handlers.onShow).toHaveBeenCalledWith(credential)
    expect(handlers.onEdit).toHaveBeenCalledWith(credential)
    expect(handlers.onDelete).toHaveBeenCalledWith(credential)
  })

  it('shows an error when the credentials of a target fail to load', async () => {
    const user = userEvent.setup()
    setup({
      loadTargetCredentials: vi.fn().mockRejectedValue(new Error('The API is off.')),
    })

    await user.click(screen.getByRole('button', { name: 'Expand com.whatsapp' }))
    expect(await screen.findByText('The API is off.')).toBeInTheDocument()
  })

  it('shows an empty state and calls add', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    setup({ groups: [], pagination: makeGroupPage([]).pagination, onAdd })

    expect(screen.getByText('Your vault is empty. Add your first credential.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add credential' }))
    expect(onAdd).toHaveBeenCalled()
  })

  it('shows the filter empty state when filters are active', () => {
    setup({ groups: [], pagination: makeGroupPage([]).pagination, filtersActive: true })
    expect(
      screen.getByText('No entry matches these filters. Try OR, or clear the filters.'),
    ).toBeInTheDocument()
  })

  it('shows a loader on the first load', () => {
    setup({ groups: [], pagination: makeGroupPage([]).pagination, loading: true })
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('pages over groups, not credentials', async () => {
    const user = userEvent.setup()
    const groups: TargetGroup[] = [1, 2, 3].map((id) =>
      makeTargetGroup({ target: { id, kind: 'domain', value: `site${id}.com` } }),
    )
    const onPageChange = vi.fn()
    setup({
      groups,
      pagination: {
        page: 1,
        page_size: 10,
        total: 25,
        total_pages: 3,
        has_next: true,
        has_previous: false,
      },
      onPageChange,
    })

    expect(screen.getByText('1–10 of 25 groups')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go to next page' }))
    await waitFor(() => expect(onPageChange).toHaveBeenCalledWith(2))
  })
})
