from app.pipeline.risk_scorer import headline_for_tier
from app.schemas import PlaybookAction, ScanReport, VerdictClaim, VerdictReport


def build_template_report(report: ScanReport) -> tuple[VerdictReport, list[PlaybookAction]]:
    fusion = report.fusion
    assert fusion is not None
    headline = headline_for_tier(fusion.tier)
    rules = set(fusion.rules)

    sentences: list[str] = []
    claims: list[VerdictClaim] = []
    highlights: list[str] = []

    if "face_and_voice_synthetic" in rules:
        sentences.append(
            "Both visual and vocal models indicate high synthetic likelihood across this clip."
        )
        highlights.append("high synthetic likelihood")
    elif report.face and report.face.score is not None and report.face.score >= 0.5:
        names = [d.name for d in report.face.detectors if d.flagged]
        if names:
            sentences.append(
                f"The visual evidence was flagged by the {' and the '.join(names)}. "
                "Treat this media as likely synthetic or manipulated."
            )
        else:
            pct = min(99, round(report.face.score * 100))
            sentences.append(
                f"The visual model estimated elevated manipulation likelihood ({pct}%)."
            )
    elif report.voice and report.voice.score is not None and report.voice.score >= 0.5:
        pct = round(report.voice.score * 100)
        sentences.append(f"The audio model estimated likely voice synthesis ({pct}%).")
    elif fusion.tier == "LOW":
        sentences.append(
            "No detector flagged this file. That does not prove it is authentic, "
            "because some fakes go undetected."
        )
    else:
        sentences.append(
            f"Combined detector likelihood scored {fusion.score}/100 ({fusion.tier})."
        )

    for det in report.face.detectors if report.face else []:
        if det.flagged:
            claims.append(
                VerdictClaim(
                    text=f"The {det.name} flagged this media. It looks for "
                    f"{det.looks_for[0].lower()}{det.looks_for[1:]}.",
                    evidence=[det.id],
                )
            )

    if report.face and report.face.regions:
        top_reg = report.face.regions[0]
        rid = top_reg.id or f"region-{top_reg.name}"
        ev = [rid]
        if report.face.peak_frame is not None:
            ev.insert(0, f"frame-{report.face.peak_frame}")
        claims.append(
            VerdictClaim(
                text=(
                    f"Model attention concentrated near the {top_reg.name} region "
                    f"(normalized score {top_reg.score:.2f})."
                ),
                evidence=ev,
            )
        )

    if report.transcript and report.transcript.status == "ok":
        flagged_segs = [s for s in report.transcript.segments if s.flags]
        if flagged_segs:
            cats = sorted({f.category for s in flagged_segs for f in s.flags})
            claims.append(
                VerdictClaim(
                    text=(
                        f"Transcript contains social-engineering cues across "
                        f"{', '.join(cats)}."
                    ),
                    evidence=[s.id for s in flagged_segs[:4]],
                )
            )
            sentences.append(
                f"Detected scam language patterns ({', '.join(cats)}); "
                "do not act on unverified requests."
            )
            highlights.append("do not act on unverified requests")

    if report.metadata and report.metadata.anomaly_count > 0:
        anoms = [f for f in report.metadata.fields if f.status == "anomaly"]
        claims.append(
            VerdictClaim(
                text=(
                    f"File provenance shows {report.metadata.anomaly_count} "
                    "metadata anomaly flag(s)."
                ),
                evidence=[a.id for a in anoms[:3]],
            )
        )

    if not claims and report.metadata and report.metadata.fields:
        claims.append(
            VerdictClaim(
                text="Media container and baseline metadata were recorded cleanly.",
                evidence=[report.metadata.fields[0].id],
            )
        )

    has_scam = bool(report.scam and report.scam.score >= 0.3)
    actions: list[PlaybookAction] = []
    if fusion.tier in ("HIGH", "CRITICAL") and has_scam:
        actions.extend(
            [
                PlaybookAction(
                    title="Hold any financial or credential action",
                    detail=(
                        "Pause transfers, approvals, or OTP sharing until identity "
                        "is verified out-of-band."
                    ),
                    urgency="now",
                ),
                PlaybookAction(
                    title="Verify sender through a trusted channel",
                    detail="Call a previously known phone number or internal directory contact.",
                    urgency="now",
                ),
                PlaybookAction(
                    title="Preserve original media and hash",
                    detail="Archive the raw upload, message headers, and this case report.",
                    urgency="today",
                ),
                PlaybookAction(
                    title="Escalate to security or platform abuse team",
                    detail="Submit the evidence package to your incident response contact.",
                    urgency="today",
                ),
            ]
        )
    elif fusion.tier in ("HIGH", "CRITICAL"):
        actions.extend(
            [
                PlaybookAction(
                    title="Treat media as likely synthetic",
                    detail=(
                        "Require a secondary live verification step before relying "
                        "on this recording."
                    ),
                    urgency="now",
                ),
                PlaybookAction(
                    title="Preserve provenance artifacts",
                    detail="Keep original container metadata and source delivery link intact.",
                    urgency="today",
                ),
            ]
        )
    elif fusion.tier == "MEDIUM":
        actions.extend(
            [
                PlaybookAction(
                    title="Request an independent source copy",
                    detail=(
                        "Re-compression or cropping can cause ambiguous scores; "
                        "verify the original."
                    ),
                    urgency="today",
                ),
                PlaybookAction(
                    title="Confirm context with the sender",
                    detail="Use a separate communication channel for sensitive decisions.",
                    urgency="this_week",
                ),
            ]
        )
    else:
        actions.append(
            PlaybookAction(
                title="Record verification result",
                detail=(
                    "The detectors did not flag this file. Check important media against "
                    "its original source before relying on it."
                ),
                urgency="this_week",
            )
        )

    verdict = VerdictReport(
        headline=headline,
        summary=" ".join(sentences),
        claims=claims,
        highlights=highlights,
        provider="template",
        model="deterministic-rules",
    )
    return verdict, actions
