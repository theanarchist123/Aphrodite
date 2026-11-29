from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

HiringStageKind = Literal["photo", "interview", "reference", "id_document", "joining"]
ComparisonBand = Literal["match", "review", "mismatch", "unavailable"]
CandidateStatus = Literal["CONSISTENT", "NEEDS_REVIEW", "IDENTITY_BREAK", "LINKED"]
QualityStatus = Literal["good", "low_quality", "unavailable"]
SpeakerRole = Literal["candidate", "interviewer", "referee"]
AlertStatus = Literal["open", "dismissed", "confirmed"]
ConsentMethod = Literal["recorded_notice", "signed_form"]


class FaceQualityReport(BaseModel):
    status: QualityStatus = "unavailable"
    frames_examined: int = 0
    frames_used: int = 0
    mean_sharpness: float = 0.0
    reason: str | None = None


class VoiceQualityReport(BaseModel):
    status: QualityStatus = "unavailable"
    candidate_speech_s: float = 0.0
    interviewer_speech_s: float = 0.0
    speaker_clusters: int = 0
    reason: str | None = None


class StageQualitySummary(BaseModel):
    face: QualityStatus | None = None
    voice: QualityStatus | None = None
    candidate_speech_s: float | None = None
    face_detail: FaceQualityReport | None = None
    voice_detail: VoiceQualityReport | None = None


class SpeakerTurnSegment(BaseModel):
    start: float
    end: float
    speaker: SpeakerRole


class ModalityMatchResult(BaseModel):
    similarity: float | None = None
    band: ComparisonBand = "unavailable"
    quality_note: str | None = None


class StageLinkComparison(BaseModel):
    id: str | None = None
    a: str
    b: str
    face: ModalityMatchResult | None = None
    voice: ModalityMatchResult | None = None


class StageDetectorSummary(BaseModel):
    id: str
    flagged: bool
    score: float | None = None


class HiringStageRecord(BaseModel):
    id: str
    kind: HiringStageKind
    label: str
    scan_id: str | None = None
    occurred_at: str | None = None
    created_at: str
    media_type: Literal["image", "audio", "video"] | None = None
    quality: StageQualitySummary = Field(default_factory=StageQualitySummary)
    detectors: list[StageDetectorSummary] = Field(default_factory=list)
    speaker_turns: list[SpeakerTurnSegment] = Field(default_factory=list)
    selected_speaker_role: SpeakerRole = "candidate"
    frame_urls: list[str] = Field(default_factory=list)
    referee_name: str | None = None
    referee_company: str | None = None
    referee_verified: bool = False
    id_last4: str | None = None


class DoppelgangerAlertRecord(BaseModel):
    id: str
    stage: str
    source_candidate_id: str | None = None
    source_ref: str | None = None
    source_name: str | None = None
    other_candidate_id: str
    other_ref: str
    other_name: str | None = None
    other_stage_id: str
    modality: Literal["face", "voice"]
    similarity: float
    status: AlertStatus = "open"
    note: str | None = None
    created_at: str


class HiringFinding(BaseModel):
    id: str
    text: str
    evidence: list[str] = Field(default_factory=list)
    severity: Literal["low", "medium", "high"] = "medium"


class HiringPlaybookStep(BaseModel):
    title: str
    detail: str
    urgency: Literal["before_next_round", "before_offer", "on_joining_day"] = "before_offer"
    done: bool = False


class CandidateResponseRecord(BaseModel):
    id: str
    finding_id: str
    text: str
    created_at: str


class ConsentRecord(BaseModel):
    recorded: bool = False
    method: ConsentMethod | None = None
    notice_version: str | None = None
    recorded_by: str | None = None
    at: str | None = None
    withdrawn_at: str | None = None


class AuditLogRecord(BaseModel):
    id: str
    actor: str
    action: str
    at: str


class CandidateCase(BaseModel):
    id: str
    ref: str
    display_name: str
    role: str
    pipeline_stage: str = "Applied"
    status: list[CandidateStatus] = Field(default_factory=lambda: ["CONSISTENT"])
    consent: ConsentRecord = Field(default_factory=ConsentRecord)
    stages: list[HiringStageRecord] = Field(default_factory=list)
    links: list[StageLinkComparison] = Field(default_factory=list)
    doppelgangers: list[DoppelgangerAlertRecord] = Field(default_factory=list)
    findings: list[HiringFinding] = Field(default_factory=list)
    playbook: list[HiringPlaybookStep] = Field(default_factory=list)
    summary: str = ""
    verdict_headline: str = "Consistent"
    responses: list[CandidateResponseRecord] = Field(default_factory=list)
    decision: str | None = None
    decided_at: str | None = None
    delete_after: str | None = None
    audit_log: list[AuditLogRecord] = Field(default_factory=list)


class CompareSideSummary(BaseModel):
    label: str
    filename: str
    media_type: Literal["image", "audio", "video"]
    face_quality: FaceQualityReport | None = None
    voice_quality: VoiceQualityReport | None = None
    best_frames: list[str] = Field(default_factory=list)
    audio_url: str | None = None


class CompareResult(BaseModel):
    compare_id: str
    side_a: CompareSideSummary
    side_b: CompareSideSummary
    face: ModalityMatchResult | None = None
    voice: ModalityMatchResult | None = None
    overall_band: ComparisonBand
    summary: str
    disclaimer: str = "Automated matching supports human review and never makes hiring decisions."


class CandidateCreateRequest(BaseModel):
    display_name: str
    role: str
    pipeline_stage: str = "Applied"


class ConsentCreateRequest(BaseModel):
    method: ConsentMethod = "recorded_notice"
    notice_version: str = "v1"
    recorded_by: str = "recruiter"
    withdrawn: bool = False


class SpeakerOverrideRequest(BaseModel):
    candidate_cluster: int = Field(ge=0, le=1)


class AlertReviewRequest(BaseModel):
    status: Literal["dismissed", "confirmed"]
    note: str = ""


class CandidateResponseRequest(BaseModel):
    finding_id: str
    text: str


class DecisionRequest(BaseModel):
    decision: Literal["hired", "rejected", "withdrawn", "hold"]
    actor: str = "recruiter"
