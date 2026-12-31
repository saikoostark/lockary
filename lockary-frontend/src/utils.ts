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
  tokens: 'API tokens',
}

export const FIELD_PLACEHOLDERS: Record<FilterField, string> = {
  target: 'github, com.whatsapp…',
  kind: '',
  email: 'me@gmail…',
  username: 'user name',
  phone: '0100…',
  tokens: '',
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
    if (node.field === 'tokens' && (!value || value === 'any')) return null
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

/** Keep a few characters at the ends and hide the rest with '*'. */
function maskPart(value: string, keepStart: number, keepEnd: number, minStars = 0): string {
  const chars = Array.from(value)
  const len = chars.length
  if (len === 0) return ''
  const hidden = len - keepStart - keepEnd
  if (hidden <= 0) {
    if (keepEnd === 0) {
      return (
        chars.slice(0, keepStart).join('') +
        '*'.repeat(Math.max(minStars, len - keepStart))
      )
    }
    if (len === 1) return '*'
    return chars[0] + '*'.repeat(Math.max(minStars, len - 2)) + chars[len - 1]
  }
  return (
    chars.slice(0, keepStart).join('') +
    '*'.repeat(Math.max(minStars, hidden)) +
    (keepEnd > 0 ? chars.slice(len - keepEnd).join('') : '')
  )
}

/** exampleemail@gmail.com -> ex********il@gm***.co* */
export function maskEmail(value: string): string {
  const email = value.trim()
  const at = email.lastIndexOf('@')
  if (at <= 0) return maskPart(email, 2, 2, 3)
  const local = maskPart(email.slice(0, at), 2, 2, 3)
  const domain = email.slice(at + 1)
  const dot = domain.lastIndexOf('.')
  if (dot <= 0) return `${local}@${maskPart(domain, 2, 0, 3)}`
  const host = maskPart(domain.slice(0, dot), 2, 0, 3)
  const tld = maskPart(domain.slice(dot + 1), 2, 0)
  return `${local}@${host}.${tld}`
}

/** johndoe -> jo***oe */
export function maskUsername(value: string): string {
  return value ? maskPart(value.trim(), 2, 2, 3) : ''
}

/** +15551234567 -> +15******567 */
export function maskPhone(value: string): string {
  return value ? maskPart(value.trim(), 3, 3, 3) : ''
}

export function maskField(field: 'email' | 'username' | 'phone', value: string): string {
  if (field === 'email') return maskEmail(value)
  if (field === 'username') return maskUsername(value)
  return maskPhone(value)
}
