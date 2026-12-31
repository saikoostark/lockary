import type {
  ApiErrorBody,
  ApiTokenSecret,
  Authenticator,
  Credential,
  CredentialPage,
  CredentialPayload,
  DuplicateQuery,
  DuplicateWarning,
  FieldQr,
  GeneratedPassword,
  Health,
  PagedQuery,
  PasswordCheck,
  PasswordPolicy,
  SearchQuery,
  Secret,
  SecretField,
  TargetGroupPage,
} from '../types'

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '/api'

export class ApiError extends Error {
  status: number
  code: string
  details: Record<string, unknown>

  constructor(status: number, error?: Partial<ApiErrorBody>) {
    super(error?.message || 'The request failed.')
    this.name = 'ApiError'
    this.status = status
    this.code = error?.code || 'error'
    this.details = error?.details || {}
  }
}

type Query = Record<string, string | number | boolean | undefined | null>

function buildQuery(params: Query = {}): string {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value))
    }
  })
  const text = query.toString()
  return text ? `?${text}` : ''
}

interface RequestOptions {
  method?: string
  body?: unknown
  params?: Query
}

async function request<T>(path: string, { method = 'GET', body, params }: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}${buildQuery(params)}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, {
      code: 'network_error',
      message: 'Cannot reach the Lockary API. Is the Django server running?',
    })
  }

  let payload: { success?: boolean; data?: T; error?: ApiErrorBody } | null = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok || !payload?.success) {
    throw new ApiError(response.status, payload?.error)
  }
  return payload.data as T
}

export const api = {
  health: () => request<Health>('/health/'),
  listCredentials: (params: PagedQuery) =>
    request<CredentialPage>('/credentials/', {
      params: { page: params.page, page_size: params.page_size },
    }),
  searchCredentials: (query: SearchQuery) =>
    request<CredentialPage>('/credentials/search/', { method: 'POST', body: query }),
  groupedCredentials: (query: SearchQuery) =>
    request<TargetGroupPage>('/credentials/grouped/', { method: 'POST', body: query }),
  targetCredentials: (targetId: number, query: SearchQuery) =>
    request<CredentialPage>(`/credentials/target/${targetId}/`, {
      method: 'POST',
      body: query,
    }),
  getCredential: (id: number) => request<Credential>(`/credentials/${id}/`),
  createCredential: (data: CredentialPayload) =>
    request<Credential>('/credentials/', { method: 'POST', body: data }),
  updateCredential: (id: number, data: Partial<CredentialPayload>) =>
    request<Credential>(`/credentials/${id}/`, { method: 'PATCH', body: data }),
  deleteCredential: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/credentials/${id}/`, { method: 'DELETE' }),
  revealSecret: (id: number) => request<Secret>(`/credentials/${id}/secret/`),
  revealToken: (id: number) => request<ApiTokenSecret>(`/tokens/${id}/secret/`),
  fieldQr: (id: number, field: SecretField) =>
    request<FieldQr>(`/credentials/${id}/qr/${field}/`),
  listAuthenticators: (search = '') =>
    request<{ items: Authenticator[] }>('/authenticators/', { params: { search } }),
  createAuthenticator: (name: string) =>
    request<Authenticator>('/authenticators/', { method: 'POST', body: { name } }),
  checkDuplicates: (params: DuplicateQuery) =>
    request<DuplicateWarning>('/credentials/duplicates/', { params: { ...params } }),
  generatePassword: (policy: PasswordPolicy) =>
    request<GeneratedPassword>('/passwords/generate/', { method: 'POST', body: { policy } }),
  validatePassword: (password: string, policy: PasswordPolicy) =>
    request<PasswordCheck>('/passwords/validate/', {
      method: 'POST',
      body: { password, policy },
    }),
}
