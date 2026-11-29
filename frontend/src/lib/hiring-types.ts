export type HiringStageKind = 'photo' | 'interview' | 'reference' | 'id_document' | 'joining'
export type ComparisonBand = 'match' | 'review' | 'mismatch' | 'unavailable'
export type CandidateStatus = 'CONSISTENT' | 'NEEDS_REVIEW' | 'IDENTITY_BREAK' | 'LINKED'
export type QualityStatus = 'good' | 'low_quality' | 'unavailable'
export type SpeakerRole = 'candidate' | 'interviewer' | 'referee'
export type AlertStatus = 'open' | 'dismissed' | 'confirmed'
export type ConsentMethod = 'recorded_notice' | 'signed_form'

export interface FaceQualityReport {
  status: QualityStatus
  frames_examined: number
  frames_used: number
  mean_sharpness: number
  reason?: string | null
}

export interface VoiceQualityReport {
  status: QualityStatus
  candidate_speech_s: number
  interviewer_speech_s: number
  speaker_clusters: number
  reason?: string | null
}

export interface StageQualitySummary {
  face?: QualityStatus | null
  voice?: QualityStatus | null
  candidate_speech_s?: number | null
  face_detail?: FaceQualityReport | null
  voice_detail?: VoiceQualityReport | null
}

export interface SpeakerTurnSegment {
  start: number
  end: number
  speaker: SpeakerRole
}

export interface ModalityMatchResult {
  similarity: number | null
  band: ComparisonBand
  quality_note?: string | null
}

export interface StageLinkComparison {
  id?: string | null
  a: string
  b: string
  face?: ModalityMatchResult | null
  voice?: ModalityMatchResult | null
}

export interface StageDetectorSummary {
  id: string
  flagged: boolean
  score?: number | null
}

export interface HiringStageRecord {
  id: string
  kind: HiringStageKind
  label: string
  scan_id?: string | null
  occurred_at?: string | null
  created_at: string
  media_type?: 'image' | 'audio' | 'video' | null
  quality: StageQualitySummary
  detectors: StageDetectorSummary[]
  speaker_turns: SpeakerTurnSegment[]
  selected_speaker_role: SpeakerRole
  frame_urls: string[]
  referee_name?: string | null
  referee_company?: string | null
  referee_verified: boolean
  id_last4?: string | null
}

export interface DoppelgangerAlertRecord {
  id: string
  stage: string
  source_candidate_id?: string | null
  source_ref?: string | null
  source_name?: string | null
  other_candidate_id: string
  other_ref: string
  other_name?: string | null
  other_stage_id: string
  modality: 'face' | 'voice'
  similarity: number
  status: AlertStatus
  note?: string | null
  created_at: string
}

export interface HiringFinding {
  id: string
  text: string
  evidence: string[]
  severity: 'low' | 'medium' | 'high'
}

export interface HiringPlaybookStep {
  title: string
  detail: string
  urgency: 'before_next_round' | 'before_offer' | 'on_joining_day'
  done: boolean
}

export interface CandidateResponseRecord {
  id: string
  finding_id: string
  text: string
  created_at: string
}

export interface ConsentRecord {
  recorded: boolean
  method?: ConsentMethod | null
  notice_version?: string | null
  recorded_by?: string | null
  at?: string | null
  withdrawn_at?: string | null
}

export interface AuditLogRecord {
  id: string
  actor: string
  action: string
  at: string
}

export interface CandidateCase {
  id: string
  ref: string
  display_name: string
  role: string
  pipeline_stage: string
  status: CandidateStatus[]
  consent: ConsentRecord
  stages: HiringStageRecord[]
  links: StageLinkComparison[]
  doppelgangers: DoppelgangerAlertRecord[]
  findings: HiringFinding[]
  playbook: HiringPlaybookStep[]
  summary: string
  verdict_headline: string
  responses: CandidateResponseRecord[]
  decision?: string | null
  decided_at?: string | null
  delete_after?: string | null
  audit_log: AuditLogRecord[]
}

export interface CompareSideSummary {
  label: string
  filename: string
  media_type: 'image' | 'audio' | 'video'
  face_quality?: FaceQualityReport | null
  voice_quality?: VoiceQualityReport | null
  best_frames: string[]
  audio_url?: string | null
}

export interface CompareResult {
  compare_id: string
  side_a: CompareSideSummary
  side_b: CompareSideSummary
  face?: ModalityMatchResult | null
  voice?: ModalityMatchResult | null
  overall_band: ComparisonBand
  summary: string
  disclaimer: string
}

export interface HiringStatsResponse {
  total_candidates: number
  consistent_count: number
  needs_review_count: number
  identity_break_count: number
  linked_count: number
  low_quality_stages: number
  alerts_open: number
  alerts_dismissed: number
  alerts_confirmed: number
  median_resolve_hours: number
  stage_funnel: Array<{
    kind: string
    total: number
    breaks: number
    reviews: number
  }>
}
