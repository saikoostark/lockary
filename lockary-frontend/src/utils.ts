import type {
  Credential,
  FilterCondition,
  FilterField,
  FilterGroup,
  FilterNode,
  Pagination,
  SearchNodeInput,
} from './types'

export const EMPTY_PAGINATION: Pagination = {
  page: 1,
  page_size: 10,
  total: 0,
  total_pages: 0,
  has_next: false,
  has_previous: false,
}

export const FIELD_LABELS: Record<FilterField, string> = {
  target: 'Domain or package',
  kind: 'Kind',
  email: 'Email',
  username: 'Username',
  phone: 'Phone',
}

export const FIELD_PLACEHOLDERS: Record<FilterField, string> = {
  target: 'github, com.whatsapp…',
  kind: '',
  email: 'me@gmail…',
  username: 'user name',
  phone: '0100…',
}

let idCounter = 0

function nextId(): string {
  idCounter += 1
  return `${Date.now()}-${idCounter}-${Math.random().toString(16).slice(2, 6)}`
}

export function newCondition(field: FilterField = 'target'): FilterCondition {
  return {
    id: nextId(),
    type: 'condition',
    field,
    value: '',
  }
}

export function newGroup(children: FilterNode[] = [newCondition()]): FilterGroup {
  return {
    id: nextId(),
    type: 'group',
    connector: 'and',
    children,
  }
}

/** Turn the editor tree into the API payload. Empty conditions are dropped. */
export function toSearchNode(node: FilterNode): SearchNodeInput | null {
  if (node.type === 'condition') {
    const value = node.value.trim()
    return value ? { type: 'condition', field: node.field, value } : null
  }

  const children = node.children
    .map(toSearchNode)
    .filter((child): child is SearchNodeInput => child !== null)

  if (children.length === 0) return null
  if (children.length === 1) return children[0]
  return { type: 'group', connector: node.connector, children }
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return 'Never'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function hasActiveConditions(node: FilterNode): boolean {
  return toSearchNode(node) !== null
}

export function targetLabel(kind: string): string {
  return kind === 'package' ? 'Package' : 'Domain'
}

export function identityText(credential: Credential): string {
  return credential.email || credential.username || credential.phone || 'No identity'
}

export function monogram(value: string): string {
  const clean = value.replace(/^www\./, '')
  return (clean[0] || '?').toUpperCase()
}
