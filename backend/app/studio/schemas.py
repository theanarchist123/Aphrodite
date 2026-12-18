from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

WorkspaceRole = Literal["owner", "recruiter", "interviewer", "manager"]
DomainStatus = Literal["unverified", "pending", "verified"]
ProofState = Literal["open", "proven", "in_doubt", "resolved", "unresolved", "waived"]
DoubtStatus = Literal[
    "RAISED",
    "CHALLENGE_SENT",
    "RESPONDED",
    "UNDER_REVIEW",
    "RESOLVED",
    "UNRESOLVED",
    "DISMISSED",
]


class UserOut(BaseModel):
    id: str
    email: str
    name: str


class WorkspaceOut(BaseModel):
    id: str
    name: str
    domain: str
    domain_status: DomainStatus
    verify_token: str | None = None
    verified_at: str | None = None
    signing_pubkey: str
    charter: dict = Field(default_factory=dict)
    created_at: str


class MembershipOut(BaseModel):
    workspace_id: str
    user_id: str
    email: str
    name: str
    role: WorkspaceRole


class AuthMeResponse(BaseModel):
    storage: str = "local"
    user: UserOut
    workspace: WorkspaceOut
    role: WorkspaceRole


class MagicLinkRequest(BaseModel):
    email: str
    name: str | None = None
    workspace_name: str | None = None


class MagicLinkResponse(BaseModel):
    sent: bool = True
    dev_token: str | None = None
    dev_verify_url: str | None = None


class VerifyTokenRequest(BaseModel):
    token: str


class DevEmailOut(BaseModel):
    id: str
    to_email: str
    subject: str
    body_text: str
    link_url: str | None = None
    created_at: str


class WorkspacePatchRequest(BaseModel):
    name: str | None = None
    domain: str | None = None
    charter: dict | None = None


class MemberAddRequest(BaseModel):
    email: str
    name: str
    role: WorkspaceRole = "interviewer"


class MemberRolePatchRequest(BaseModel):
    role: WorkspaceRole


class AuditEventOut(BaseModel):
    id: str
    workspace_id: str | None = None
    case_id: str | None = None
    actor: str
    action: str
    target: str | None = None
    detail: dict | None = None
    at: str


class ProofStateMap(BaseModel):
    presence: ProofState = "open"
    identity: ProofState = "open"
    ability: ProofState = "open"
    handover: ProofState = "open"


class TodayDocketItem(BaseModel):
    id: str
    kind: Literal["doubt", "challenge_response", "ready_for_decision", "day_one_due"]
    case_id: str
    case_ref: str
    candidate_name: str
    role_title: str
    proof_state: ProofStateMap
    reason: str
    deadline: str | None = None
    action_label: str
    action_to: str


class TodayDialItem(BaseModel):
    id: str
    kind: Literal["interview", "proof_room", "challenge_deadline"]
    label: str
    case_id: str
    scheduled_at: str


class TodayResponse(BaseModel):
    docket: list[TodayDocketItem] = Field(default_factory=list)
    dial: list[TodayDialItem] = Field(default_factory=list)
    recent_resolutions: list[AuditEventOut] = Field(default_factory=list)
    open_doubts_count: int = 0
