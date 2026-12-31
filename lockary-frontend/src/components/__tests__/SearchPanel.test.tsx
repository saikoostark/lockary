import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import SearchPanel from '../SearchPanel'
import type { FilterGroup } from '../../types'
import { newCondition, newGroup, toSearchNode } from '../../utils'

function setup(initial: FilterGroup = newGroup()) {
  const onChange = vi.fn()
  const onSearch = vi.fn()
  const onReset = vi.fn()

  function Harness() {
    const [group, setGroup] = useState(initial)
    return (
      <SearchPanel
        group={group}
        ordering="-created_at"
        onChange={(next) => {
          setGroup(next)
          onChange(next)
        }}
        onOrderingChange={vi.fn()}
        onSearch={onSearch}
        onReset={onReset}
        loading={false}
      />
    )
  }

  render(<Harness />)
  return { onChange, onSearch, onReset }
}

describe('SearchPanel', () => {
  it('types into the first condition and searches', async () => {
    const user = userEvent.setup()
    const { onChange, onSearch } = setup()

    await user.type(screen.getByLabelText('Filter value 1'), 'github')
    expect(onChange).toHaveBeenCalled()
    const next = onChange.mock.calls.at(-1)?.[0] as FilterGroup
    expect(next.children[0]).toMatchObject({ field: 'target', value: 'github' })

    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(onSearch).toHaveBeenCalledTimes(1)
  })

  it('adds a second condition to the root group', async () => {
    const user = userEvent.setup()
    const { onChange } = setup()

    const addButtons = screen.getAllByRole('button', { name: 'Add condition' })
    await user.click(addButtons[addButtons.length - 1])

    const next = onChange.mock.calls.at(-1)?.[0] as FilterGroup
    expect(next.children).toHaveLength(2)
    expect(next.children.every((child) => child.type === 'condition')).toBe(true)
  })

  it('adds a nested group', async () => {
    const user = userEvent.setup()
    const { onChange } = setup()

    const addGroupButtons = screen.getAllByRole('button', { name: 'Add group' })
    await user.click(addGroupButtons[addGroupButtons.length - 1])

    const next = onChange.mock.calls.at(-1)?.[0] as FilterGroup
    expect(next.children).toHaveLength(2)
    expect(next.children[1].type).toBe('group')
    expect(screen.getAllByTestId('filter-group-nested')).toHaveLength(1)
  })

  it('toggles the connector of a group', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(
      newGroup([newCondition('target'), newCondition('email')]),
    )

    expect(screen.getByRole('button', { name: 'Change to OR' })).toHaveTextContent('AND')
    await user.click(screen.getByRole('button', { name: 'Change to OR' }))

    const next = onChange.mock.calls.at(-1)?.[0] as FilterGroup
    expect(next.connector).toBe('or')
  })

  it('removes a nested group', async () => {
    const user = userEvent.setup()
    const { onChange } = setup(newGroup([newCondition('target'), newGroup()]))

    await user.click(screen.getByRole('button', { name: 'Remove group' }))

    const next = onChange.mock.calls.at(-1)?.[0] as FilterGroup
    expect(next.children).toHaveLength(1)
    expect(next.children[0].type).toBe('condition')
  })

  it('filters credentials by tokens', async () => {
    const user = userEvent.setup()
    const { onChange } = setup()

    await user.click(screen.getByLabelText('Field'))
    await user.click(await screen.findByRole('option', { name: 'API tokens' }))
    expect(toSearchNode(onChange.mock.calls.at(-1)?.[0] as FilterGroup)).toBeNull()

    await user.click(screen.getByLabelText('Tokens'))
    await user.click(await screen.findByRole('option', { name: 'Has tokens' }))
    expect(
      toSearchNode(onChange.mock.calls.at(-1)?.[0] as FilterGroup),
    ).toEqual({ type: 'condition', field: 'tokens', value: 'has' })
  })

  it('clears all conditions', async () => {
    const user = userEvent.setup()
    const { onReset } = setup()

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(onReset).toHaveBeenCalledTimes(1)
  })
})
