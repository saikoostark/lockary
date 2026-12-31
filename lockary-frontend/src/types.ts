export type Mode = 'light' | 'dark'

export type TargetKind = 'domain' | 'package'

export interface PasswordPolicy {
  min_length: number
  has_lowercase: boolean
  has_uppercase: boolean
  has_number: boolean
  has_special: boolean
}

export interface PasswordIssue {
  code: string
  message: string
}

export interface Target {
  id: number
  kind: TargetKind
  value: string
}

export interface ApiToken {
  id: number
  label: string
  has_token: boolean
  created_at: string | null
  updated_at: string | null
}

export interface ApiTokenInput {
  id?: number
  label: string
  token: string
}

export interface ApiTokenSecret {
  id: number
  label: string
  token: string
  credential_id: number
}

export interface Credential {
  id: number
  target: Target
  label: string
  email: string
  username: string
  phone: string
  recovery_email: string
  authenticator: string
  has_password: boolean
  password_policy: PasswordPolicy
  token_count: number
  tokens: ApiToken[]
  created_at: string | null
  updated_at: string | null
  last_accessed_at: string | null
}

export interface Pagination {
  page: number
  page_size: number
  total: number
  total_pages: number
  has_next: boolean
  has_previous: boolean
}

export interface CredentialPage {
  items: Credential[]
  pagination: Pagination
}

export interface TargetGroup {
  target: Target
  credential_count: number
  latest_created_at: string | null
}

export interface TargetGroupPage {
  groups: TargetGroup[]
  pagination: Pagination
  total_credentials: number
}

export type SecretField = 'password' | 'email' | 'username' | 'phone' | 'recovery_email'

export interface Authenticator {
  id: number
  name: string
}

export interface SecretToken {
  id: number
  label: string
  token: string
  qr_code: string
}

export interface Secret {
  id: number
  password: string
  qr_code: string
  tokens: SecretToken[]
  last_accessed_at: string | null
}

export interface FieldQr {
  field: SecretField
  qr_code: string
}

export interface Health {
  status: string
  key_available: boolean
}

export interface DuplicateWarning {
  has_matches: boolean
  matches: Credential[]
}

export interface GeneratedPassword {
  password: string
  policy: PasswordPolicy
}

export interface PasswordCheck {
  valid: boolean
  errors: PasswordIssue[]
}

export type FilterField = 'target' | 'kind' | 'email' | 'username' | 'phone' | 'tokens'

export type Connector = 'and' | 'or'

export interface FilterCondition {
  id: string
  type: 'condition'
  field: FilterField
  value: string
}

export interface FilterGroup {
  id: string
  type: 'group'
  connector: Connector
  children: FilterNode[]
}

export type FilterNode = FilterCondition | FilterGroup

export type SearchNodeInput =
  | { type: 'condition'; field: FilterField; value: string }
  | { type: 'group'; connector: Connector; children: SearchNodeInput[] }

export interface CredentialPayload {
  kind: TargetKind
  target: string
  label: string
  email: string
  username: string
  phone: string
  recovery_email: string
  authenticator: string
  password?: string
  password_confirm?: string
  policy: PasswordPolicy
  tokens?: ApiTokenInput[]
}

export interface PagedQuery {
  page?: number
  page_size?: number
}

export interface SearchQuery extends PagedQuery {
  groups?: SearchNodeInput
  ordering: string
}

export interface DuplicateQuery {
  kind: TargetKind
  target: string
  email?: string
  username?: string
  phone?: string
  exclude_id?: number
}

export interface ApiErrorBody {
  code: string
  message: string
  details: Record<string, unknown>
}
