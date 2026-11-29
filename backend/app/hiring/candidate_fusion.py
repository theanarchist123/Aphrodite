from __future__ import annotations

from app.hiring.schemas import (
    CandidateStatus,
    DoppelgangerAlertRecord,
    HiringFinding,
    HiringStageRecord,
    StageLinkComparison,
)


def evaluate_candidate_case(
    stages: list[HiringStageRecord],
    links: list[StageLinkComparison],
    doppelgangers: list[DoppelgangerAlertRecord],
) -> tuple[list[CandidateStatus], str, str, list[HiringFinding]]:
    """Deterministically fuse stage links, detector flags, quality, and open alerts.

    Enforces clear, non-accusatory wording ('match', 'no match', 'needs review')
    with zero automated rejection logic.
    """
    findings: list[HiringFinding] = []
    stage_by_id = {s.id: s for s in stages}
    stage_label = {s.id: s.label for s in stages}

    has_mismatch = False
    has_review = False

    # 1. Stage-to-stage comparisons
    for idx, link in enumerate(links):
        la = stage_label.get(link.a, link.a)
        lb = stage_label.get(link.b, link.b)
        for modality_name, mod_res in (("face", link.face), ("voice", link.voice)):
            if mod_res is None:
                continue
            if mod_res.band == "mismatch":
                has_mismatch = True
                sim_txt = f"{mod_res.similarity:.2f}" if mod_res.similarity is not None else "n/a"
                findings.append(
                    HiringFinding(
                        id=f"f-link-{idx}-{modality_name}",
                        text=(
                            f"{modality_name.title()} comparison between '{la}' and '{lb}' "
                            f"is a no match (similarity {sim_txt})."
                        ),
                        evidence=[f"{la} vs {lb} · {modality_name}"],
                        severity="high",
                    )
                )
            elif mod_res.band == "review":
                has_review = True
                note = mod_res.quality_note or "Signal falls in the review band."
                findings.append(
                    HiringFinding(
                        id=f"f-rev-{idx}-{modality_name}",
                        text=(
                            f"{modality_name.title()} comparison between '{la}' and '{lb}' "
                            f"needs review. {note}"
                        ),
                        evidence=[f"{la} vs {lb} · {modality_name}"],
                        severity="medium",
                    )
                )

    # 2. Synthetic media flags & signal quality on individual stages
    for s in stages:
        flagged_detectors = [d.id for d in s.detectors if d.flagged]
        if flagged_detectors:
            has_review = True
            findings.append(
                HiringFinding(
                    id=f"f-det-{s.id}",
                    text=(
                        f"Stage '{s.label}' triggered synthetic-media detector signals "
                        f"({', '.join(flagged_detectors)}) and needs review."
                    ),
                    evidence=[s.label, *flagged_detectors],
                    severity="high",
                )
            )
        if s.quality.face == "low_quality":
            has_review = True
            findings.append(
                HiringFinding(
                    id=f"f-fq-{s.id}",
                    text=(
                        f"Stage '{s.label}' has low face signal quality "
                        "(blurry, small, or profile pose); human review required."
                    ),
                    evidence=[s.label],
                    severity="low",
                )
            )
        if s.quality.voice == "low_quality":
            has_review = True
            speech_s = s.quality.candidate_speech_s or 0.0
            findings.append(
                HiringFinding(
                    id=f"f-vq-{s.id}",
                    text=(
                        f"Stage '{s.label}' has limited candidate speech ({speech_s:.1f}s), "
                        "which is below the 10s reliability threshold."
                    ),
                    evidence=[s.label],
                    severity="low",
                )
            )

    # 3. Cross-candidate doppelganger alerts (open or confirmed)
    active_alerts = [a for a in doppelgangers if a.status in ("open", "confirmed")]
    has_linked = len(active_alerts) > 0
    for alert in active_alerts:
        src_label = stage_label.get(alert.stage, stage_by_id.get(alert.stage, alert.stage))
        if isinstance(src_label, HiringStageRecord):
            src_label = src_label.label
        findings.append(
            HiringFinding(
                id=f"f-alert-{alert.id}",
                text=(
                    f"{alert.modality.title()} signal in '{src_label}' matches existing "
                    f"candidate {alert.other_ref} (similarity {alert.similarity:.2f}; "
                    f"status: {alert.status})."
                ),
                evidence=[str(src_label), alert.other_ref],
                severity="high",
            )
        )

    if len(stages) >= 2:
        comparable_bands = [
            b
            for lnk in links
            for b in (
                lnk.face.band if lnk.face else None,
                lnk.voice.band if lnk.voice else None,
            )
            if b in ("match", "review", "mismatch")
        ]
        if not comparable_bands:
            has_review = True
            findings.append(
                HiringFinding(
                    id="f-incomplete-links",
                    text=(
                        "No comparable face or voice signals linked across stages; "
                        "verify uploads and inspect individual forensic reports."
                    ),
                    evidence=[s.label for s in stages],
                    severity="medium",
                )
            )

    statuses: list[CandidateStatus] = []
    if has_mismatch:
        statuses.append("IDENTITY_BREAK")
    if has_linked:
        statuses.append("LINKED")
    if has_review and not has_mismatch:
        statuses.append("NEEDS_REVIEW")
    if not statuses:
        statuses = ["CONSISTENT"]

    if "IDENTITY_BREAK" in statuses and "LINKED" in statuses:
        headline = "Identity mismatch across stages and linked profile detected"
        summary = (
            "Face or voice signals do not match across all hiring rounds, and a cross-application "
            "similarity alert is active. Human verification is required before proceeding."
        )
    elif "IDENTITY_BREAK" in statuses:
        headline = "Identity break between hiring rounds"
        summary = (
            "At least one stage comparison shows a no match below threshold. "
            "Verify candidate identity directly and review recorded notes."
        )
    elif "LINKED" in statuses:
        headline = "Linked signal across separate applications"
        summary = (
            "An open cross-candidate similarity alert links this profile to another dossier. "
            "Review both profiles before making any hiring decision."
        )
    elif "NEEDS_REVIEW" in statuses:
        headline = "Needs human review"
        summary = (
            "Signal quality, borderline similarity, or detector flags require human review "
            "before confirming consistency."
        )
    else:
        if len(links) == 0 and len(stages) <= 1:
            headline = "Awaiting comparison stages"
            summary = (
                "Candidate dossier initialized. Upload additional hiring stages to trace "
                "cross-round face and voice consistency."
            )
        else:
            headline = "Consistent across recorded rounds"
            summary = (
                "Face and voice identity signals match across recorded hiring stages with "
                "no active cross-candidate alerts."
            )

    return statuses, headline, summary, findings
