export type MediaType = 'image' | 'audio' | 'video'
export type ScanStatus = 'queued' | 'running' | 'complete' | 'failed'
export type ScanStage = 'separate' | 'detect' | 'examine' | 'fuse' | 'report'
export type RiskTier = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type VerdictHeadline =
  | 'Nothing detected'
  | 'Authentic' // older saved reports only
  | 'Inconclusive'
  | 'Suspicious'
  | 'Manipulated'
export type ModalityStatus = 'ok' | 'no_face' | 'unavailable'
export type MetadataFieldStatus = 'ok' | 'anomaly' | 'note'
export type AgreementType = 'both_real' | 'face_only' | 'voice_only' | 'both_fake'
export type ActionUrgency = 'now' | 'today' | 'this_week'
export type ScamCategory =
  | 'urgency'
  | 'payment'
  | 'secrecy'
  | 'credential'
  | 'reward'
  | 'authority'

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    hint: string
  }
}

export interface TimingsMs {
  total: number
  detect: number
  transcribe: number
  llm: number
}

export interface MediaInfo {
  type: MediaType
  filename: string
  source_url: string | null
  mime: string
  size_bytes: number
  sha256: string
  duration_s: number | null
  width: number | null
  height: number | null
}

export interface FrameScore {
  index: number
  t: number
  score: number | null
  face_found: boolean
}

export interface RegionScore {
  id?: string | null
  name: string
  score: number
  anchor: [number, number]
}

export interface DetectorScore {
  id: string
  name: string
  looks_for: string
  raw_score: number
  threshold: number
  flagged: boolean
}

export interface FaceReport {
  status: ModalityStatus
  score: number | null
  frames: FrameScore[]
  peak_frame: number | null
  face_box: [number, number, number, number] | null
  regions: RegionScore[]
  detectors?: DetectorScore[]
  heatmap_note?: string | null
}

export interface VoiceWindow {
  id?: string | null
  start: number
  end: number
  score: number
}

export interface VoiceReport {
  status: 'ok' | 'unavailable'
  reason?: string | null
  score: number | null
  windows: VoiceWindow[]
}

export interface ScamFlag {
  start: number
  end: number
  phrase: string
  category: ScamCategory
}

export interface TranscriptSegment {
  id: string
  start: number
  end: number
  text: string
  flags: ScamFlag[]
}

export interface TranscriptReport {
  status: 'ok' | 'unavailable'
  reason?: string | null
  language?: string | null
  segments: TranscriptSegment[]
}

export interface ScamSummary {
  score: number
  categories: Record<string, number>
}

export interface MetadataField {
  id: string
  key: string
  value: string
  status: MetadataFieldStatus
  reading: string
}

export interface ProvenanceEvent {
  label: string
  at: string | null
  detail: string
  gap_before: boolean
}

export interface MetadataReport {
  status: 'ok' | 'unavailable'
  fields: MetadataField[]
  timeline: ProvenanceEvent[]
  anomaly_count: number
}

export interface SignalContribution {
  signal: string
  points: number
}

export interface FusionReport {
  score: number
  tier: RiskTier
  contributions: SignalContribution[]
  rules: string[]
  agreement: AgreementType | null
}

export interface VerdictClaim {
  text: string
  evidence: string[]
}

export interface VerdictReport {
  headline: VerdictHeadline
  summary: string
  claims: VerdictClaim[]
  highlights: string[]
  provider: string
  model: string
}

export interface PlaybookAction {
  title: string
  detail: string
  urgency: ActionUrgency
  done: boolean
}

export interface ScanReport {
  schema_version: number
  scan_id: string
  case_number: string
  status: ScanStatus
  stage?: ScanStage | null
  error?: string | null
  created_at: string
  timings_ms: TimingsMs
  media: MediaInfo
  face: FaceReport | null
  voice: VoiceReport | null
  transcript: TranscriptReport | null
  scam: ScamSummary | null
  metadata: MetadataReport | null
  fusion: FusionReport | null
  verdict: VerdictReport | null
  actions: PlaybookAction[]
}

export interface ScanCreateResponse {
  scan_id: string
  case_number: string
  status: ScanStatus
}

export interface ScanStatusResponse {
  schema_version: number
  scan_id: string
  case_number: string
  status: ScanStatus
  stage: ScanStage | null
  error: string | null
  created_at: string
}

export interface StageEvent {
  scan_id: string
  status: ScanStatus
  stage: ScanStage | 'complete' | 'failed'
  message: string
  progress: number
}

export interface HistoryItem {
  id: string
  case_number: string
  created_at: string
  media_type: MediaType
  filename: string
  face_score: number | null
  voice_score: number | null
  scam_score: number | null
  fused_score: number | null
  risk_tier: RiskTier | null
  verdict: VerdictHeadline | null
  total_ms: number | null
}

export interface HistoryResponse {
  items: HistoryItem[]
  next_cursor: string | null
}

export interface StatsResponse {
  days: number
  total_scans: number
  previous_period_delta: number
  flagged_count: number
  flagged_rate: number
  critical_count: number
  median_scan_ms: number
  tier_distribution: Record<RiskTier, number>
  daily_counts: Array<{ date: string; count: number }>
  media_breakdown: Array<{
    media_type: MediaType
    total: number
    flagged: number
    rate: number
  }>
  top_scam_phrases: Array<{ phrase: string; category: string; hits: number }>
}

export interface UrlPreviewResponse {
  url: string
  domain: string
  content_type: string
  media_type: MediaType
  size_bytes: number | null
  filename: string
  thumbnail?: string | null
}
