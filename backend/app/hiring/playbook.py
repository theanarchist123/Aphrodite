from __future__ import annotations

from app.hiring.schemas import CandidateCase, HiringPlaybookStep


def build_hiring_playbook(case: CandidateCase) -> list[HiringPlaybookStep]:
    """Generate actionable, human-centered playbook steps grouped by hiring milestone."""
    steps: list[HiringPlaybookStep] = []
    statuses = set(case.status)
    stage_labels = {s.id: s.label for s in case.stages}

    if "IDENTITY_BREAK" in statuses:
        mismatch_links = [
            lnk
            for lnk in case.links
            if (lnk.face and lnk.face.band == "mismatch")
            or (lnk.voice and lnk.voice.band == "mismatch")
        ]
        pair_desc = (
            f" ({stage_labels.get(mismatch_links[0].a, '')} vs "
            f"{stage_labels.get(mismatch_links[0].b, '')})"
            if mismatch_links
            else ""
        )
        steps.append(
            HiringPlaybookStep(
                title="Hold a short live follow-up call with camera on",
                detail=(
                    f"Biometric mismatch detected across recorded rounds{pair_desc}. "
                    "Verify candidate live on video with a recruiter present."
                ),
                urgency="before_next_round",
            )
        )
        steps.append(
            HiringPlaybookStep(
                title="Invite a written candidate clarification",
                detail=(
                    "Record the candidate's explanation using the Response slot in case a "
                    "different device, mic, or authorized proxy accommodation was used."
                ),
                urgency="before_offer",
            )
        )

    if "LINKED" in statuses:
        steps.append(
            HiringPlaybookStep(
                title="Review linked cross-application profiles",
                detail=(
                    "Resolve open alerts in the Constellation view with a written note "
                    "confirming whether applications belong to the same person."
                ),
                urgency="before_next_round",
            )
        )

    low_q_stages = [
        s
        for s in case.stages
        if s.quality.face == "low_quality" or s.quality.voice == "low_quality"
    ]
    if low_q_stages:
        labels = ", ".join(s.label for s in low_q_stages[:3])
        steps.append(
            HiringPlaybookStep(
                title="Collect clearer audio/video for low-quality stages",
                detail=(
                    f"Low signal quality in {labels} routed comparisons to needs review. "
                    "Ensure adequate lighting and >=10s uninterrupted candidate speech."
                ),
                urgency="before_next_round",
            )
        )

    unverified_refs = [
        s for s in case.stages if s.kind == "reference" and not s.referee_verified
    ]
    if unverified_refs:
        steps.append(
            HiringPlaybookStep(
                title="Verify referee via official company switchboard",
                detail=(
                    "Confirm referee employment through a publicly listed company number "
                    "and mark verified on the Reference Card."
                ),
                urgency="before_offer",
            )
        )

    if not steps:
        steps.append(
            HiringPlaybookStep(
                title="Proceed with standard panel review",
                detail=(
                    "Recorded hiring stages show consistent face and voice signals with "
                    "no active review flags."
                ),
                urgency="before_offer",
            )
        )

    steps.append(
        HiringPlaybookStep(
            title="Complete Day-1 live onboarding confirmation",
            detail=(
                "Confirm the individual joining on day one matches earlier recorded rounds "
                "and finalize data-retention schedule."
            ),
            urgency="on_joining_day",
        )
    )
    return steps
