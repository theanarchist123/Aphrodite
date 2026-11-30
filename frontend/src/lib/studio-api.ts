import { ApiClientError } from '@/lib/api'
import type {
  AuthMeResponse,
  HiringRole,
  SealCheckResult,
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

export async function verifyWorkspaceDomain(payload: {
  method: 'dns' | 'email'
  simulate_confirm?: boolean
}): Promise<Workspace> {
  const res = await fetch(`${API_BASE}/workspace/domain/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function fetchRecipeTemplates(): Promise<{ items: HiringRole[] }> {
  const res = await fetch(`${API_BASE}/recipe-templates`, { credentials: 'include' })
  return parseJson(res)
}

export async function listRoles(): Promise<{ items: HiringRole[] }> {
  const res = await fetch(`${API_BASE}/roles`, { credentials: 'include' })
  return parseJson(res)
}

export async function createRole(payload: {
  title: string
  team: string
  location_policy: string
  requirements: Array<{ id: string; text: string }>
  recipe: HiringRole['recipe']
  target_days_per_stage?: number
}): Promise<HiringRole> {
  const res = await fetch(`${API_BASE}/roles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function getRole(roleId: string): Promise<HiringRole> {
  const res = await fetch(`${API_BASE}/roles/${encodeURIComponent(roleId)}`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function updateRole(
  roleId: string,
  payload: Partial<{
    title: string
    team: string
    location_policy: string
    status: string
    requirements: Array<{ id: string; text: string }>
    recipe: HiringRole['recipe']
  }>,
): Promise<HiringRole> {
  const res = await fetch(`${API_BASE}/roles/${encodeURIComponent(roleId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function createInvite(
  roleId: string,
  payload: { candidate_name: string; candidate_email: string },
): Promise<{
  case: { id: string; ref: string; candidate_name: string }
  seal_code: string
  passage_token: string
  invite_url: string
}> {
  const res = await fetch(`${API_BASE}/roles/${encodeURIComponent(roleId)}/invites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function checkPublicSeal(code: string): Promise<SealCheckResult> {
  const res = await fetch(`${API_BASE}/seal/${encodeURIComponent(code)}`)
  return parseJson(res)
}

export async function fetchPublicCharter(workspaceId: string): Promise<{
  workspace_id: string
  name: string
  domain: string
  domain_status: string
  charter: Workspace['charter']
  retention_days_after_close: number
  safety_notice: string
}> {
  const res = await fetch(`${API_BASE}/charter/${encodeURIComponent(workspaceId)}`)
  return parseJson(res)
}

export async function fetchPassageLanding(token: string): Promise<{
  case: {
    id: string
    ref: string
    candidate_name: string
    role_title: string
    stage: string
  }
  workspace: { id: string; name: string; domain: string; domain_status: string }
  seal: SealCheckResult
  recipe: HiringRole['recipe']
  burden_minutes: number
  consent: { recorded: boolean; method?: string; at?: string; withdrawn_at?: string | null }
  safety_notice: string
}> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}`)
  return parseJson(res)
}

export async function submitPassageConsent(
  token: string,
  payload: {
    method: string
    device?: string
    connection?: string
    withdrawn?: boolean
  },
) {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function submitAccommodation(
  token: string,
  payload: { reason: string; preferred_alternative: string },
) {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/accommodation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}
