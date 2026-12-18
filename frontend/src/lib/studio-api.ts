import { ApiClientError } from '@/lib/api'
import type {
  AuditEventOut,
  AuthMeResponse,
  HiringRole,
  ProofKind,
  ProofStateMap,
  RoleRequirement,
  SealCheckResult,
  StudioCase,
  StudioClaim,
  StudioDoubt,
  StudioEvidence,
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
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${API_BASE}/me`, { credentials: 'include', cache: 'no-store' })
      return await parseJson<AuthMeResponse>(res)
    } catch (err) {
      if (!isGatewayFailure(err) || attempt >= 2) throw err
      await wait(500 * (attempt + 1))
    }
  }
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

export interface IdMaskPreviewResponse {
  preview_id: string
  doc_type: string
  preview_data_url: string
  last4: string
  mask_method: string
  mask_verified: boolean
  doc_recognized?: boolean
  face_detected?: boolean
  warnings?: string[]
  boxes_norm: number[][]
  detectors: Array<{ id: string; flagged: boolean; score?: number | null }>
}

export async function maskIdCard(
  token: string,
  payload: {
    doc_type: 'aadhaar' | 'pan'
    image_b64: string
    manual_boxes_norm?: number[][]
    last4?: string
  },
): Promise<IdMaskPreviewResponse> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/id/mask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function confirmMaskedId(
  token: string,
  payload: {
    preview_id: string
    doc_type: 'aadhaar' | 'pan'
    manual_boxes_norm?: number[][]
    last4?: string
  },
): Promise<{
  saved: boolean
  doc_id: string
  evidence_id: string
  last4: string
  mask_verified: boolean
  doc_recognized?: boolean
  face_detected?: boolean
  warnings?: string[]
  doubts?: Array<{ id: string; type: string; reason: string }>
  proof_state: ProofStateMap
}> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/id/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function fetchPresencePhrase(token: string): Promise<{ phrase: string }> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/presence-phrase`)
  return parseJson(res)
}

export interface ProofRoomUploadResponse {
  complete: boolean
  processing?: boolean
  upload_id?: string
  received_chunks?: number
  total_chunks?: number
  evidence_id?: string
  quality?: Record<string, unknown>
  detectors?: Array<{ id: string; flagged: boolean; score?: number | null }>
  comparisons?: Array<{
    modality: string
    against_kind: string
    similarity: number | null
    band: string
    quality_note?: string | null
  }>
  doubts?: Array<{ id: string; type: string; reason: string }>
  warnings?: string[]
  verified?: boolean
  proof_state?: ProofStateMap
}

function wait(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

function isGatewayFailure(err: unknown) {
  return err instanceof TypeError ||
    (err instanceof ApiClientError && [502, 503, 504].includes(err.status))
}

export async function uploadProofRoomStep(
  token: string,
  step: string,
  formData: FormData,
): Promise<ProofRoomUploadResponse> {
  const base = `${API_BASE}/p/${encodeURIComponent(token)}`
  const uploadId = String(formData.get('upload_id'))
  const finalPart = Number(formData.get('chunk_index')) + 1 === Number(formData.get('total_chunks'))
  formData.set('background', 'true')
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${base}/room/${encodeURIComponent(step)}`, {
        method: 'POST', body: formData,
      })
      const result = await parseJson<ProofRoomUploadResponse>(res)
      if (!result.processing) return result
      break
    } catch (err) {
      if (!isGatewayFailure(err)) throw err
      if (finalPart) break
      if (attempt >= 2) throw err
      await wait(500 * (attempt + 1))
    }
  }

  // A gateway can lose the final response after the server accepted the file.
  // Check the same upload before asking the candidate to send it again.
  const deadline = Date.now() + 300_000
  let missing = 0
  while (Date.now() < deadline) {
    await wait(1500)
    try {
      const res = await fetch(`${base}/uploads/${encodeURIComponent(uploadId)}`, { cache: 'no-store' })
      const result = await parseJson<ProofRoomUploadResponse>(res)
      if (!result.processing) return result
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'upload_missing' && ++missing < 3) continue
      if (!isGatewayFailure(err)) throw err
    }
  }
  throw new Error('Processing is taking longer than expected. Refresh to check your saved steps.')
}

export interface RoomProgress {
  started: boolean
  submitted: boolean
  required: string[]
  saved: string[]
  missing: string[]
}

export async function updateRoom(token: string, action: 'start' | 'submit'): Promise<RoomProgress> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/room/${action}`, { method: 'POST' })
  return parseJson(res)
}

export interface PassageJourneyResponse {
  room?: RoomProgress
  case: {
    id: string
    ref: string
    candidate_name: string
    role_title: string
    stage: string
    proof_state: ProofStateMap
    delete_after?: string | null
  }
  recipe: HiringRole['recipe']
  evidence: Array<{
    id: string
    kind: string
    label: string
    proof: ProofKind
    step: string
    flagged?: boolean
    needs_retry?: boolean
    created_at: string
  }>
  doubts: Array<{
    id: string
    proof: ProofKind
    status: StudioDoubt['status']
    message: string
    created_at: string
  }>
}

export async function fetchPassageJourney(token: string): Promise<PassageJourneyResponse> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/journey`)
  return parseJson(res)
}

export interface StudioCaseDetailResponse {
  case: StudioCase & { consent_recorded: boolean }
  id_document: {
    id: string
    type: 'aadhaar' | 'pan'
    last4: string
    mask_method: string
    mask_verified: boolean
    masked_image_url: string
  } | null
  evidence: StudioEvidence[]
  doubts: StudioDoubt[]
  comparisons?: Array<{
    id: string
    evidence_a_id: string
    evidence_b_id: string
    modality: string
    similarity: number | null
    band: string
    quality_note: string
    label_a?: string | null
    label_b?: string | null
    created_at: string
  }>
  audit_log: AuditEventOut[]
}

export async function fetchStudioCase(caseId: string): Promise<StudioCaseDetailResponse> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function waiveCaseProof(
  caseId: string,
  payload: { proof: ProofKind; reason: string },
): Promise<{ proof_state: ProofStateMap }> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/waive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function uploadCaseResume(
  caseId: string,
  payload: { text?: string; filename?: string; file?: File },
): Promise<{ case_id: string; ref: string; chars: number; resume_text: string }> {
  if (payload.file) {
    const fd = new FormData()
    fd.append('file', payload.file)
    const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/resume`, {
      method: 'POST',
      credentials: 'include',
      body: fd,
    })
    return parseJson(res)
  }
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ text: payload.text ?? '', filename: payload.filename ?? 'resume.txt' }),
  })
  return parseJson(res)
}

export async function fetchCaseClaims(caseId: string): Promise<{
  case_id: string
  requirements: RoleRequirement[]
  resume_text: string
  claims: StudioClaim[]
}> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/claims`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function extractCaseClaims(caseId: string): Promise<{ claims: StudioClaim[] }> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/claims/extract`, {
    method: 'POST',
    credentials: 'include',
  })
  return parseJson(res)
}

export async function patchClaim(
  claimId: string,
  payload: {
    status?: 'pending' | 'approved' | 'removed'
    text?: string
    type?: string
    requirement_ids?: string[]
  },
) {
  const res = await fetch(`${API_BASE}/claims/${encodeURIComponent(claimId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function createInterview(
  caseId: string,
  payload: { step: string; question_ids?: string[] },
): Promise<{ id: string; case_id: string; step: string; status: string }> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/interviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export interface InterviewKitResponse {
  interview: {
    id: string
    case_id: string
    case_ref: string
    candidate_name: string
    role_title: string
    step: string
    status: string
    scheduled_at?: string | null
    recording_evidence_id?: string | null
    proof_state: ProofStateMap
  }
  requirements: RoleRequirement[]
  approved_claims: Array<{
    id: string
    type: string
    text: string
    requirement_ids: string[]
    evidence_status: string
    questions: Array<{
      id: string
      text: string
      ladder: string[]
      reached_rung?: number | null
    }>
  }>
  ratings: Array<{
    id: string
    user_id: string
    sealed: boolean
    submitted_at: string
    scores: Record<string, number> | null
    recommendation: string | null
    notes: string | null
  }>
}

export async function fetchInterviewKit(interviewId: string): Promise<InterviewKitResponse> {
  const res = await fetch(`${API_BASE}/interviews/${encodeURIComponent(interviewId)}/kit`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function markInterviewLadder(
  interviewId: string,
  payload: { question_id: string; rung: 1 | 2 | 3 },
) {
  const res = await fetch(`${API_BASE}/interviews/${encodeURIComponent(interviewId)}/marks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function uploadInterviewRecording(interviewId: string, file: File) {
  const fd = new FormData()
  fd.append('file', file)
  const res = await fetch(`${API_BASE}/interviews/${encodeURIComponent(interviewId)}/recording`, {
    method: 'POST',
    credentials: 'include',
    body: fd,
  })
  return parseJson(res)
}

export async function submitSealedRating(
  interviewId: string,
  payload: {
    scores: Record<string, number>
    recommendation: 'strong_yes' | 'yes' | 'mixed' | 'no'
    notes: string
  },
): Promise<{ id: string; sealed: boolean; submitted_at: string }> {
  const res = await fetch(`${API_BASE}/interviews/${encodeURIComponent(interviewId)}/rating`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function fetchRoleRiver(roleId: string): Promise<{
  role: {
    id: string
    title: string
    team: string
    location_policy: string
    target_days_per_stage: number
    stages: string[]
  }
  cases: Array<{
    id: string
    ref: string
    candidate_name: string
    stage: string
    days_in_stage: number
    stuck: boolean
    proof_state: ProofStateMap
    open_doubts_count: number
    created_at: string
  }>
}> {
  const res = await fetch(`${API_BASE}/roles/${encodeURIComponent(roleId)}/river`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function moveCaseStage(caseId: string, stage: string) {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/stage`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ stage }),
  })
  return parseJson(res)
}

export async function fetchEvidenceExhibit(evidenceId: string): Promise<{
  id: string
  case_id: string
  case_ref: string
  candidate_name: string
  kind: string
  label: string
  proof: ProofKind
  step: string
  media_path?: string | null
  quality: Record<string, unknown>
  detectors: Array<{ id: string; flagged: boolean; score?: number | null }>
  speaker_turns: Array<{ start: number; end: number; speaker: string; text?: string }>
  metadata: Record<string, unknown>
  captured_at: string
  captured_by: string
  delete_after?: string | null
  doubts: Array<{ id: string; type: string; status: string; reason: string }>
  audit_log: AuditEventOut[]
}> {
  const res = await fetch(`${API_BASE}/evidence/${encodeURIComponent(evidenceId)}`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function fetchStudioDoubts(params?: {
  status?: string
  sensor?: string
  role_id?: string
}): Promise<{
  items: StudioDoubt[]
  sensor_dismissal_rates: Record<string, number>
}> {
  const sp = new URLSearchParams()
  if (params?.status) sp.set('status', params.status)
  if (params?.sensor) sp.set('sensor', params.sensor)
  if (params?.role_id) sp.set('role_id', params.role_id)
  const qs = sp.toString() ? `?${sp.toString()}` : ''
  const res = await fetch(`${API_BASE}/doubts${qs}`, { credentials: 'include' })
  return parseJson(res)
}

export async function sendDoubtChallenge(
  doubtId: string,
  payload: { type: string; deadline_hours?: number; note?: string },
): Promise<{ challenge_id: string; status: string; deadline: string }> {
  const res = await fetch(`${API_BASE}/doubts/${encodeURIComponent(doubtId)}/challenge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function actOnDoubt(
  doubtId: string,
  action: 'resolve' | 'dismiss' | 'unresolve',
  reason: string,
): Promise<{ id: string; status: string; resolution_note: string; proof_state: ProofStateMap }> {
  const res = await fetch(`${API_BASE}/doubts/${encodeURIComponent(doubtId)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ reason }),
  })
  return parseJson(res)
}

export async function fetchPassageDoubt(
  token: string,
  doubtId: string,
): Promise<{
  id: string
  case_ref: string
  role_title: string
  proof: ProofKind
  status: StudioDoubt['status']
  message: string
  allowed_challenges: string[]
  challenge?: StudioDoubt['challenge']
}> {
  const res = await fetch(
    `${API_BASE}/p/${encodeURIComponent(token)}/doubts/${encodeURIComponent(doubtId)}`,
  )
  return parseJson(res)
}

export async function respondToChallengeRoom(
  token: string,
  doubtId: string,
  payload: { door: string; response_text?: string; file?: File },
) {
  if (payload.file) {
    const fd = new FormData()
    fd.append('door', payload.door)
    fd.append('response_text', payload.response_text ?? '')
    fd.append('file', payload.file)
    const res = await fetch(
      `${API_BASE}/p/${encodeURIComponent(token)}/doubts/${encodeURIComponent(doubtId)}/respond`,
      { method: 'POST', body: fd },
    )
    return parseJson(res)
  }
  const res = await fetch(
    `${API_BASE}/p/${encodeURIComponent(token)}/doubts/${encodeURIComponent(doubtId)}/respond`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ door: payload.door, response_text: payload.response_text ?? '' }),
    },
  )
  return parseJson(res)
}

export interface DecisionRoomResponse {
  case: {
    id: string
    ref: string
    candidate_name: string
    role_title: string
    stage: string
    proof_state: ProofStateMap
    hire_blocked: boolean
    delete_after?: string | null
    closed_at?: string | null
  }
  requirements: RoleRequirement[]
  claims: Array<{
    id: string
    type: string
    text: string
    requirement_ids: string[]
    evidence_status: string
  }>
  ratings: Array<{
    id: string
    interview_id: string
    step: string
    interviewer_name: string
    sealed: boolean
    submitted_at: string
    scores: Record<string, number> | null
    recommendation: string | null
    notes: string | null
  }>
  disagreements: Array<{ key: string; min: number; max: number; spread: number }>
  decision: {
    id: string
    outcome: 'hire' | 'dont_hire' | 'hold'
    reason: string
    decided_by: string
    created_at: string
  } | null
  offer: {
    id: string
    seal_code: string
    seal_status: string
    doc_hash: string
    compensation: string
    joining_date: string
    body_text: string
    accepted_at?: string | null
  } | null
}

export async function fetchDecisionRoom(caseId: string): Promise<DecisionRoomResponse> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/decide`, {
    credentials: 'include',
  })
  return parseJson(res)
}

export async function revealCaseRatings(caseId: string) {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/reveal`, {
    method: 'POST',
    credentials: 'include',
  })
  return parseJson(res)
}

export async function recordCaseDecision(
  caseId: string,
  payload: { outcome: 'hire' | 'dont_hire' | 'hold'; reason: string },
) {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function createSignedOffer(
  caseId: string,
  payload: { compensation: string; joining_date: string; body_text: string },
): Promise<{
  id: string
  seal_id: string
  seal_code: string
  doc_hash: string
  joining_date: string
  compensation: string
}> {
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/offer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return parseJson(res)
}

export async function withdrawOffer(offerId: string, reason = 'Offer withdrawn by employer') {
  const res = await fetch(`${API_BASE}/offers/${encodeURIComponent(offerId)}/withdraw`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ reason }),
  })
  return parseJson(res)
}

export async function verifyDayOneGate(
  caseId: string,
  payload: { mode: 'camera_match' | 'in_person_verified'; note?: string; file?: File },
): Promise<{
  gate_open: boolean
  band: string
  similarity?: number | null
  proof_state?: ProofStateMap
  delete_after?: string
  guidance?: string
}> {
  const fd = new FormData()
  fd.append('mode', payload.mode)
  if (payload.note) fd.append('note', payload.note)
  if (payload.file) fd.append('file', payload.file)
  const res = await fetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}/day-one`, {
    method: 'POST',
    credentials: 'include',
    body: fd,
  })
  return parseJson(res)
}

export async function fetchPassageOffer(token: string): Promise<{
  offer: {
    id: string
    role_title: string
    compensation: string
    joining_date: string
    body_text: string
    accepted_at?: string | null
    seal: SealCheckResult & { doc_hash?: string }
  } | null
}> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/offer`)
  return parseJson(res)
}

export async function acceptPassageOffer(token: string) {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/offer/accept`, {
    method: 'POST',
  })
  return parseJson(res)
}

export async function fetchPassageDataInventory(token: string): Promise<{
  case: {
    id: string
    ref: string
    candidate_name: string
    role_title: string
    slim_due_at?: string | null
    slimmed_at?: string | null
    delete_after?: string | null
    closed_at?: string | null
  }
  consent: { recorded: boolean; recorded_at?: string | null; withdrawn_at?: string | null }
  id_document?: { type: string; last4: string; mask_method: string; mask_verified: boolean } | null
  evidence: Array<{ id: string; kind: string; label: string; proof: ProofKind; created_at: string }>
}> {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/data`)
  return parseJson(res)
}

export async function requestPassageDataDeletion(token: string) {
  const res = await fetch(`${API_BASE}/p/${encodeURIComponent(token)}/data/delete`, {
    method: 'POST',
  })
  return parseJson(res)
}

export interface StudioInsightsResponse {
  days: number
  tiles: {
    cases_open: number
    median_days_to_decision: number
    doubts_open: number
    doubts_resolved_30d: number
  }
  delta_funnel: Array<{ stage: string; count: number; pct_of_invited: number }>
  sensor_report_card: Array<{
    sensor: string
    total_doubts: number
    resolved: number
    dismissed: number
    unresolved: number
    dismissal_rate: number
    false_alarm_warning: boolean
  }>
  fairness_lens: {
    min_group_size: number
    suppressed_groups_count: number
    groups: Array<{
      dimension: string
      group: string
      cases_count: number
      doubt_rate: number
      dismissal_rate: number
    }>
  }
  burden: {
    roles: Array<{ role_id: string; role_title: string; median_minutes: number }>
    proof_room_dropoff_pct: number
  }
}

export async function fetchStudioInsights(days = 90): Promise<StudioInsightsResponse> {
  const res = await fetch(`${API_BASE}/studio/insights?days=${days}`, {
    credentials: 'include',
  })
  return parseJson(res)
}
