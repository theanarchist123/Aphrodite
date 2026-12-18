from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

MediaType = Literal["image", "audio", "video"]
ScanStatus = Literal["queued", "running", "complete", "failed"]
ScanStage = Literal["separate", "detect", "examine", "fuse", "report", "embed", "match"]
RiskTier = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
# "Authentic" is kept only so that reports saved earlier still load
VerdictHeadline = Literal[
    "Nothing detected", "Authentic", "Inconclusive", "Suspicious", "Manipulated"
]
ModalityStatus = Literal["ok", "no_face", "unavailable"]
MetadataFieldStatus = Literal["ok", "anomaly", "note"]
AgreementType = Literal["both_real", "face_only", "voice_only", "both_fake"]
ActionUrgency = Literal["now", "today", "this_week"]
ScamCategory = Literal["urgency", "payment", "secrecy", "credential", "reward", "authority"]


class ErrorDetail(BaseModel):
    code: str
    message: str
    hint: str


class ErrorResponse(BaseModel):
    error: ErrorDetail


class TimingsMs(BaseModel):
    total: int = 0
    detect: int = 0
    transcribe: int = 0
    llm: int = 0


class MediaInfo(BaseModel):
    type: MediaType
    filename: str
    source_url: str | None = None
    mime: str
    size_bytes: int
    sha256: str
    duration_s: float | None = None
    width: int | None = None
    height: int | None = None


class FrameScore(BaseModel):
    index: int
    t: float
    score: float | None = Field(ge=0.0, le=1.0)
    face_found: bool = True


class RegionScore(BaseModel):
    id: str | None = None
    name: str
    score: float = Field(ge=0.0, le=1.0)
    anchor: tuple[float, float]


class DetectorScore(BaseModel):
    id: str
    name: str
    looks_for: str
    raw_score: float = Field(ge=0.0, le=1.0)
    threshold: float = Field(ge=0.0, le=1.0)
    flagged: bool


class FaceReport(BaseModel):
    status: ModalityStatus = "ok"
    score: float | None = Field(default=None, ge=0.0, le=1.0)
    frames: list[FrameScore] = Field(default_factory=list)
    peak_frame: int | None = None
    face_box: list[int] | None = None
    regions: list[RegionScore] = Field(default_factory=list)
    detectors: list[DetectorScore] = Field(default_factory=list)
    heatmap_note: str | None = None


class VoiceWindow(BaseModel):
    id: str | None = None
    start: float
    end: float
    score: float = Field(ge=0.0, le=1.0)


class VoiceReport(BaseModel):
    status: Literal["ok", "unavailable"] = "ok"
    reason: str | None = None
    score: float | None = Field(default=None, ge=0.0, le=1.0)
    windows: list[VoiceWindow] = Field(default_factory=list)


class ScamFlag(BaseModel):
    start: int
    end: int
    phrase: str
    category: ScamCategory


class TranscriptSegment(BaseModel):
    id: str
    start: float
    end: float
    text: str
    flags: list[ScamFlag] = Field(default_factory=list)


class TranscriptReport(BaseModel):
    status: Literal["ok", "unavailable"] = "unavailable"
    reason: str | None = None
    language: str | None = None
    segments: list[TranscriptSegment] = Field(default_factory=list)


class ScamSummary(BaseModel):
    score: float = Field(default=0.0, ge=0.0, le=1.0)
    categories: dict[str, int] = Field(
        default_factory=lambda: {
            "urgency": 0,
            "payment": 0,
            "secrecy": 0,
            "credential": 0,
            "reward": 0,
            "authority": 0,
        }
    )


class MetadataField(BaseModel):
    id: str
    key: str
    value: str
    status: MetadataFieldStatus = "ok"
    reading: str


class ProvenanceEvent(BaseModel):
    label: str
    at: str | None = None
    detail: str
    gap_before: bool = False


class MetadataReport(BaseModel):
    status: Literal["ok", "unavailable"] = "ok"
    fields: list[MetadataField] = Field(default_factory=list)
    timeline: list[ProvenanceEvent] = Field(default_factory=list)
    anomaly_count: int = 0


class SignalContribution(BaseModel):
    signal: str
    points: float


class FusionReport(BaseModel):
    score: int = Field(ge=0, le=100)
    tier: RiskTier
    contributions: list[SignalContribution] = Field(default_factory=list)
    rules: list[str] = Field(default_factory=list)
    agreement: AgreementType | None = None


class VerdictClaim(BaseModel):
    text: str
    evidence: list[str] = Field(default_factory=list)


class VerdictReport(BaseModel):
    headline: VerdictHeadline
    summary: str
    claims: list[VerdictClaim] = Field(default_factory=list)
    highlights: list[str] = Field(default_factory=list)
    provider: str = "template"
    model: str = "deterministic"


class PlaybookAction(BaseModel):
    title: str
    detail: str
    urgency: ActionUrgency = "today"
    done: bool = False


class ScanReport(BaseModel):
    schema_version: int = 1
    scan_id: str
    case_number: str
    status: ScanStatus
    stage: ScanStage | None = None
    error: str | None = None
    created_at: str
    timings_ms: TimingsMs = Field(default_factory=TimingsMs)
    media: MediaInfo
    face: FaceReport | None = None
    voice: VoiceReport | None = None
    transcript: TranscriptReport | None = None
    scam: ScamSummary | None = None
    metadata: MetadataReport | None = None
    fusion: FusionReport | None = None
    verdict: VerdictReport | None = None
    actions: list[PlaybookAction] = Field(default_factory=list)


class ScanCreateResponse(BaseModel):
    scan_id: str
    case_number: str
    status: ScanStatus


class ScanStatusResponse(BaseModel):
    schema_version: int = 1
    scan_id: str
    case_number: str
    status: ScanStatus
    stage: ScanStage | None = None
    error: str | None = None
    created_at: str


class StageEvent(BaseModel):
    scan_id: str
    status: ScanStatus
    stage: ScanStage | Literal["complete", "failed"]
    message: str
    progress: int = Field(ge=0, le=100)


class ActionToggleRequest(BaseModel):
    done: bool


class UrlAnalyzeRequest(BaseModel):
    url: str
