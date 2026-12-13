import { describe, expect, it } from 'vitest'

import { newCondition, newGroup, toSearchNode } from './utils'

describe('toSearchNode', () => {
  it('returns null when every condition is empty', () => {
    expect(toSearchNode(newGroup())).toBeNull()
  })

  it('drops empty conditions', () => {
    const filled = { ...newCondition('target'), value: ' github ' }
    const node = toSearchNode(newGroup([filled, newCondition('email')]))

    expect(node).toEqual({ type: 'condition', field: 'target', value: 'github' })
  })

  it('builds (a and b) or (c and d)', () => {
    const a = { ...newCondition('target'), value: 'github' }
    const b = { ...newCondition('email'), value: 'dev' }
    const c = { ...newCondition('target'), value: 'gitlab' }
    const d = { ...newCondition('email'), value: 'other' }

    const root = newGroup([newGroup([a, b]), newGroup([c, d])])
    root.connector = 'or'

    expect(toSearchNode(root)).toEqual({
      type: 'group',
      connector: 'or',
      children: [
        {
          type: 'group',
          connector: 'and',
          children: [
            { type: 'condition', field: 'target', value: 'github' },
            { type: 'condition', field: 'email', value: 'dev' },
          ],
        },
        {
          type: 'group',
          connector: 'and',
          children: [
            { type: 'condition', field: 'target', value: 'gitlab' },
            { type: 'condition', field: 'email', value: 'other' },
          ],
        },
      ],
    })
  })

  it('keeps a deeper group as a group', () => {
    const inner = newGroup([
      { ...newCondition('email'), value: 'dev' },
      { ...newCondition('phone'), value: '0100' },
    ])
    const outer = newGroup([{ ...newCondition('target'), value: 'github' }, inner])

    const node = toSearchNode(outer)
    expect(node?.type).toBe('group')
    if (node?.type !== 'group') return
    expect(node.children[1].type).toBe('group')
  })
})
