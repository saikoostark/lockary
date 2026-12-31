import type { Credential, CredentialPage, TargetGroup, TargetGroupPage } from './types'

export function makeCredential(overrides: Partial<Credential> = {}): Credential {
  return {
    id: 1,
    target: { id: 1, kind: 'domain', value: 'example.com' },
    label: '',
    email: 'me@example.com',
    username: '',
    phone: '',
    recovery_email: '',
    authenticator: '',
    has_password: true,
    token_count: 0,
    tokens: [],
    password_policy: {
      min_length: 12,
      has_lowercase: true,
      has_uppercase: true,
      has_number: true,
      has_special: true,
    },
    created_at: '2026-01-01T10:00:00Z',
    updated_at: '2026-01-01T10:00:00Z',
    last_accessed_at: null,
    ...overrides,
  }
}

export function makePage(items: Credential[] = []): CredentialPage {
  return {
    items,
    pagination: {
      page: 1,
      page_size: 10,
      total: items.length,
      total_pages: items.length ? 1 : 0,
      has_next: false,
      has_previous: false,
    },
  }
}

export function makeTargetGroup(overrides: Partial<TargetGroup> = {}): TargetGroup {
  return {
    target: { id: 1, kind: 'domain', value: 'example.com' },
    credential_count: 1,
    latest_created_at: '2026-01-01T10:00:00Z',
    ...overrides,
  }
}

export function makeGroupPage(groups: TargetGroup[] = []): TargetGroupPage {
  return {
    groups,
    pagination: {
      page: 1,
      page_size: 10,
      total: groups.length,
      total_pages: groups.length ? 1 : 0,
      has_next: false,
      has_previous: false,
    },
    total_credentials: groups.reduce((sum, group) => sum + group.credential_count, 0),
  }
}
