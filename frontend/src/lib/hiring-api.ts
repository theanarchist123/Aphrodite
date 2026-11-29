import { ApiClientError } from '@/lib/api'
import type {
  CandidateCase,
  CompareResult,
  ConsentMethod,
  DoppelgangerAlertRecord,
  HiringStageKind,
  HiringStatsResponse,
} from '@/lib/hiring-types'

const API_BASE = '/api'

async function parseErr(res: Response): Promise<never> {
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
    if (typeof body?.detail === 'string' && body.detail) {
      throw new ApiClientError(res.status, 'http_error', `${body.detail} (${res.status})`)
    }
  } catch (e) {
    if (e instanceof ApiClientError) throw e
  }
  throw new ApiClientError(res.status, 'request_failed', `Request failed (${res.status})`)
}

export async function compareTwoMedia(fileA: File, fileB: File): Promise<CompareResult> {
  const form = new FormData()
  form.append('file_a', fileA)
  form.append('file_b', fileB)
  const res = await fetch(`${API_BASE}/hiring/compare`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CompareResult>
}

export async function listCandidates(params?: {
  status?: string
  role?: string
  q?: string
}): Promise<{ items: CandidateCase[]; next_cursor: string | null }> {
  const sp = new URLSearchParams()
  if (params?.status && params.status !== 'ALL') sp.set('status', params.status)
  if (params?.role) sp.set('role', params.role)
  if (params?.q) sp.set('q', params.q)
  const res = await fetch(`${API_BASE}/candidates?${sp.toString()}`)
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<{ items: CandidateCase[]; next_cursor: string | null }>
}

export async function createCandidate(payload: {
  display_name: string
  role: string
  pipeline_stage?: string
}): Promise<CandidateCase> {
  const res = await fetch(`${API_BASE}/candidates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function getCandidate(id: string): Promise<CandidateCase> {
  const res = await fetch(`${API_BASE}/candidates/${encodeURIComponent(id)}`)
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function recordConsent(
  candidateId: string,
  payload: { method: ConsentMethod; recorded_by?: string; withdrawn?: boolean },
): Promise<CandidateCase> {
  const res = await fetch(`${API_BASE}/candidates/${encodeURIComponent(candidateId)}/consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function uploadHiringStage(
  candidateId: string,
  payload: {
    file: File
    kind: HiringStageKind
    label: string
    occurred_at?: string
    referee_name?: string
    referee_company?: string
    id_last4?: string
  },
): Promise<{ stage_id: string; scan_id: string; status: string }> {
  const form = new FormData()
  form.append('file', payload.file)
  form.append('kind', payload.kind)
  form.append('label', payload.label)
  if (payload.occurred_at) form.append('occurred_at', payload.occurred_at)
  if (payload.referee_name) form.append('referee_name', payload.referee_name)
  if (payload.referee_company) form.append('referee_company', payload.referee_company)
  if (payload.id_last4) form.append('id_last4', payload.id_last4)

  const res = await fetch(`${API_BASE}/candidates/${encodeURIComponent(candidateId)}/stages`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<{ stage_id: string; scan_id: string; status: string }>
}

export async function overrideStageSpeaker(
  candidateId: string,
  stageId: string,
  candidateCluster: 0 | 1,
): Promise<CandidateCase> {
  const res = await fetch(
    `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/stages/${encodeURIComponent(stageId)}/speaker`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate_cluster: candidateCluster }),
    },
  )
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function verifyReferee(
  candidateId: string,
  stageId: string,
  verified: boolean,
): Promise<CandidateCase> {
  const res = await fetch(
    `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/stages/${encodeURIComponent(stageId)}/referee-verify`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verified }),
    },
  )
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function compareCandidateStages(
  candidateId: string,
  stageA: string,
  stageB: string,
): Promise<CompareResult> {
  const res = await fetch(
    `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/compare?a=${encodeURIComponent(stageA)}&b=${encodeURIComponent(stageB)}`,
  )
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CompareResult>
}

export async function listAlerts(): Promise<{
  alerts: DoppelgangerAlertRecord[]
  nodes: Array<{ id: string; ref: string; display_name: string; role: string }>
}> {
  const res = await fetch(`${API_BASE}/alerts`)
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<{
    alerts: DoppelgangerAlertRecord[]
    nodes: Array<{ id: string; ref: string; display_name: string; role: string }>
  }>
}

export async function reviewAlert(
  alertId: string,
  status: 'dismissed' | 'confirmed',
  note: string,
): Promise<DoppelgangerAlertRecord> {
  const res = await fetch(`${API_BASE}/alerts/${encodeURIComponent(alertId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, note }),
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<DoppelgangerAlertRecord>
}

export async function addCandidateResponse(
  candidateId: string,
  findingId: string,
  text: string,
): Promise<CandidateCase> {
  const res = await fetch(`${API_BASE}/candidates/${encodeURIComponent(candidateId)}/responses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finding_id: findingId, text }),
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function recordDecision(
  candidateId: string,
  decision: 'hired' | 'rejected' | 'withdrawn' | 'hold',
): Promise<CandidateCase> {
  const res = await fetch(`${API_BASE}/candidates/${encodeURIComponent(candidateId)}/decision`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, actor: 'recruiter' }),
  })
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<CandidateCase>
}

export async function deleteCandidate(candidateId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/candidates/${encodeURIComponent(candidateId)}`, {
    method: 'DELETE',
  })
  if (!res.ok) await parseErr(res)
}

export async function fetchHiringStats(): Promise<HiringStatsResponse> {
  const res = await fetch(`${API_BASE}/hiring/stats`)
  if (!res.ok) await parseErr(res)
  return res.json() as Promise<HiringStatsResponse>
}

export function candidatePdfUrl(candidateId: string): string {
  return `${API_BASE}/candidates/${encodeURIComponent(candidateId)}/brief.pdf`
}
