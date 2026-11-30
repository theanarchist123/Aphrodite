import { ApiClientError } from '@/lib/api'
import type {
  AuthMeResponse,
  TodayResponse,
  Workspace,
  WorkspaceRole,
} from '@/lib/studio-types'

const API_BASE = '/api'

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    try {
      const body = (await res.json()) as {
        error?: { code: string; message: string; hint?: string }
        detail?: string
      }
      if (body?.error) {
        throw new ApiClientError(
          res.status,
          body.error.code,
          body.error.message,
          body.error.hint ?? '',
        )
      }
      if (body?.detail) {
        throw new ApiClientError(res.status, 'http_error', body.detail)
      }
    } catch (e) {
      if (e instanceof ApiClientError) throw e
    }
    throw new ApiClientError(res.status, 'request_failed', `Request failed (${res.status})`)
  }
  return res.json() as Promise<T>
}

export async function fetchMe(): Promise<AuthMeResponse> {
  const res = await fetch(`${API_BASE}/me`, { credentials: 'include' })
  return parseJson<AuthMeResponse>(res)
}

export async function requestMagicLink(payload: {
  email: string
  name?: string
  workspace_name?: string
}): Promise<{ sent: boolean; dev_token?: string | null; dev_verify_url?: string | null }> {
  const res = await fetch(`${API_BASE}/auth/magic-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function verifyMagicToken(token: string): Promise<AuthMeResponse> {
  const res = await fetch(`${API_BASE}/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ token }),
  })
  return parseJson<AuthMeResponse>(res)
}

export async function signOutStudio(): Promise<void> {
  await fetch(`${API_BASE}/auth/signout`, {
    method: 'POST',
    credentials: 'include',
  })
}

export async function fetchDevInbox(): Promise<
  Array<{ id: string; to_email: string; subject: string; body_text: string; link_url?: string | null; created_at: string }>
> {
  const res = await fetch(`${API_BASE}/dev/inbox`, { credentials: 'include' })
  return parseJson(res)
}

export async function fetchToday(): Promise<TodayResponse> {
  const res = await fetch(`${API_BASE}/studio/today`, { credentials: 'include' })
  return parseJson<TodayResponse>(res)
}

export async function fetchWorkspace(): Promise<Workspace> {
  const res = await fetch(`${API_BASE}/workspace`, { credentials: 'include' })
  return parseJson<Workspace>(res)
}

export async function updateWorkspace(payload: {
  name?: string
  domain?: string
  charter?: Record<string, unknown>
}): Promise<Workspace> {
  const res = await fetch(`${API_BASE}/workspace`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson<Workspace>(res)
}

export async function addWorkspaceMember(payload: {
  email: string
  name: string
  role: WorkspaceRole
}) {
  const res = await fetch(`${API_BASE}/workspace/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}
