export type WorkspaceRole = 'owner' | 'recruiter' | 'interviewer' | 'manager'
export type DomainStatus = 'unverified' | 'pending' | 'verified'
export type ProofState = 'open' | 'proven' | 'in_doubt' | 'resolved' | 'unresolved' | 'waived'
export type ProofKind = 'presence' | 'identity' | 'ability' | 'handover'

export interface ProofStateMap {
  presence: ProofState
  identity: ProofState
  ability: ProofState
  handover: ProofState
}

export interface Workspace {
  id: string
  name: string
  domain: string
  domain_status: DomainStatus
  verify_token?: string | null
  verified_at?: string | null
  signing_pubkey: string
  charter: {
    summary?: string
    retention_days?: number
    contact?: string
    proofs_by_role?: Array<{ role: string; summary: string }>
  }
  created_at: string
}

export interface StudioUser {
  id: string
  email: string
  name: string
}

export interface AuthMeResponse {
  storage?: string
  user: StudioUser
  workspace: Workspace
  role: WorkspaceRole
}

export interface RecipeBlock {
  id: string
  type:
    | 'identity_anchor'
    | 'presence_phrase'
    | 'presence_headturn'
    | 'screening_question'
    | 'work_sample'
    | 'live_interview'
    | 'reference'
    | 'day_one_check'
  label: string
  proof: ProofKind
  minutes: number
  strength: 'none' | 'light' | 'standard' | 'strict'
  prompt?: string
}

export interface RecipeStep {
  id: string
  name: string
  blocks: RecipeBlock[]
}

export interface RoleRequirement {
  id: string
  text: string
}

export interface HiringRole {
  id: string
  workspace_id: string
  title: string
  team: string
  location_policy: string
  status: 'open' | 'paused' | 'closed'
  requirements: RoleRequirement[]
  recipe: {
    steps: RecipeStep[]
  }
  target_days_per_stage: number
  created_at: string
  candidates_count?: number
  open_doubts_count?: number
  burden_minutes?: number
}

export interface StudioEvidence {
  id: string
  case_id: string
  kind: string
  label: string
  proof: ProofKind
  step: string
  scan_id?: string | null
  media_path?: string | null
  quality: Record<string, unknown>
  detectors: Array<{ id: string; flagged: boolean; score?: number | null }>
  speaker_turns: Array<{ start: number; end: number; speaker: string }>
  captured_at: string
  captured_by: string
  created_at: string
}

export interface StudioDoubt {
  id: string
  case_id: string
  case_ref?: string
  candidate_name?: string
  role_title?: string
  type: string
  proof: ProofKind
  status:
    | 'RAISED'
    | 'CHALLENGE_SENT'
    | 'RESPONDED'
    | 'UNDER_REVIEW'
    | 'RESOLVED'
    | 'UNRESOLVED'
    | 'DISMISSED'
  raised_by: string
  evidence_ids: string[]
  allowed_challenges: string[]
  reason: string
  resolution_note?: string | null
  resolved_by?: string | null
  created_at: string
  resolved_at?: string | null
  sensor_dismissal_rate?: number | null
  challenge?: {
    id: string
    type: string
    status: string
    deadline: string
    response_text?: string | null
    responded_at?: string | null
  } | null
}

export interface StudioClaim {
  id: string
  case_id: string
  type: 'skill' | 'project' | 'role' | 'achievement' | 'credential'
  text: string
  source_sentence: string
  requirement_ids: string[]
  status: 'pending' | 'approved' | 'removed'
  evidence_status: 'untested' | 'supported' | 'thin' | 'contradicted'
  questions: Array<{
    id: string
    text: string
    ladder: string[]
    interview_id?: string | null
    reached_rung?: number | null
  }>
}

export interface StudioCase {
  id: string
  workspace_id: string
  role_id: string
  role_title: string
  ref: string
  candidate_name: string
  candidate_email: string
  candidate_initials: string
  stage: string
  days_in_stage: number
  stuck: boolean
  proof_state: ProofStateMap
  portrait_svg?: string
  consent_recorded: boolean
  consent_at?: string | null
  delete_after?: string | null
  slim_due_at?: string | null
  slimmed_at?: string | null
  created_at: string
  closed_at?: string | null
  evidence: StudioEvidence[]
  doubts: StudioDoubt[]
  claims: StudioClaim[]
  decision?: {
    id: string
    outcome: 'hire' | 'dont_hire' | 'hold'
    reason: string
    decided_by: string
    created_at: string
  } | null
  offer?: {
    id: string
    seal_code: string
    joining_date: string
    accepted_at?: string | null
    status: 'active' | 'withdrawn'
  } | null
}

export interface TodayDocketItem {
  id: string
  kind: 'doubt' | 'challenge_response' | 'ready_for_decision' | 'day_one_due'
  case_id: strOrDefault
  case_ref: string
  candidate_name: string
  role_title: string
  proof_state: ProofStateMap
  reason: string
  deadline?: string | null
  action_label: string
  action_to: string
}

type strOrDefault = string

export interface TodayDialItem {
  id: string
  kind: 'interview' | 'proof_room' | 'challenge_deadline'
  label: string
  case_id: string
  scheduled_at: string
}

export interface AuditEventOut {
  id: string
  workspace_id?: string | null
  case_id?: string | null
  actor: string
  action: string
  target?: string | null
  detail?: Record<string, unknown> | null
  at: string
}

export interface TodayResponse {
  docket: TodayDocketItem[]
  dial: TodayDialItem[]
  recent_resolutions: AuditEventOut[]
  open_doubts_count: number
}

export interface SealCheckResult {
  valid: boolean
  status: 'active' | 'withdrawn' | 'invalid'
  reason?: string
  code: string
  workspace_name?: string
  domain?: string
  domain_status?: DomainStatus
  document_type?: string
  issued_at?: string
  withdrawn_at?: string | null
  candidate_initials?: string | null
  lookalike_warning?: string | null
}
