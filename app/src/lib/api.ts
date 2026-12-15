import type { HealthData, RunRecord, SleepRecord } from '@/types/health'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
const TOKEN_KEY = 'rhythm-auth-token-v1'
const USER_KEY = 'rhythm-auth-user-v1'

export type SyncKind = 'run' | 'sleep'
export type SyncRecord = RunRecord | SleepRecord

export interface SyncChangeInput {
  kind: SyncKind
  id: string
  deleted: boolean
  record?: SyncRecord
}

export interface SyncChange {
  kind: SyncKind
  id: string
  deleted: boolean
  revision: number
  updatedAt: string
  record?: SyncRecord
}

export interface PullResponse {
  changes: SyncChange[]
  nextCursor: number
  serverRevision: number
  hasMore: boolean
}

export interface PushResponse {
  changes: SyncChange[]
  serverRevision: number
}

export interface CaptchaResponse {
  id: string
  image: string
  expiresAt: string
}

export interface RegisterInput {
  username: string
  email: string
  password: string
  captchaId: string
  captchaCode: string
}

interface AuthResponse {
  token: string
  tokenType: string
  expiresAt: string
  user: { id: number; username: string; email: string | null }
}

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const authStorage = {
  token: () => localStorage.getItem(TOKEN_KEY),
  username: () => localStorage.getItem(USER_KEY),
  save: (token: string, username: string) => {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(USER_KEY, username)
  },
  clear: () => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  },
}

async function request<T>(path: string, options: RequestInit = {}, authenticated = true): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  const token = authStorage.token()
  if (authenticated && token) headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接同步服务器，记录仍保存在当前设备')
  }
  const contentType = response.headers.get('content-type') ?? ''
  const body = contentType.includes('application/json') ? await response.json() : null
  if (!response.ok) {
    if (response.status === 401 && authenticated) {
      authStorage.clear()
      window.dispatchEvent(new Event('rhythm-auth-expired'))
    }
    throw new ApiError(response.status, body?.code ?? 'HTTP_ERROR', body?.message ?? `服务器返回 ${response.status}`)
  }
  return body as T
}

export async function loginRequest(username: string, password: string): Promise<AuthResponse> {
  const result = await request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }, false)
  authStorage.save(result.token, username)
  return result
}

export async function registerRequest(input: RegisterInput): Promise<AuthResponse> {
  const result = await request<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  }, false)
  authStorage.save(result.token, result.user.username)
  return result
}

export const captchaRequest = () => request<CaptchaResponse>('/auth/captcha', {}, false)
export const meRequest = () => request<{ user: string }>('/auth/me')
export const logoutRequest = () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' })
export const pullRequest = (since: number) => request<PullResponse>(`/sync?since=${encodeURIComponent(since)}`)
export const pushRequest = (changes: SyncChangeInput[]) => request<PushResponse>('/sync', { method: 'POST', body: JSON.stringify({ changes }) })
export const importRequest = (data: HealthData, replaceAll: boolean) => request<{ serverRevision: number; runs: number; sleepDays: number }>(`/import?replaceAll=${replaceAll}`, { method: 'POST', body: JSON.stringify(data) })
export const getPreferencesRequest = () => request<unknown>('/preferences')
export const putPreferencesRequest = (preferences: unknown) => request<unknown>('/preferences', { method: 'PUT', body: JSON.stringify(preferences) })
