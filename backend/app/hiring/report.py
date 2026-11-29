from __future__ import annotations

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app.hiring.schemas import CandidateCase


def _safe_ascii(text: str) -> str:
    """Sanitize Unicode punctuation so core Helvetica PDF fonts never choke."""
    replacements = {
        "—": "-",
        "–": "-",
        "·": "|",
        "•": "*",
        "’": "'",
        "‘": "'",
        "“": '"',
        "”": '"',
        "↔": "<->",
    }
    out = text
    for k, v in replacements.items():
        out = out.replace(k, v)
    return out.encode("latin-1", errors="replace").decode("latin-1")


class _BriefPDF(FPDF):
    def footer(self) -> None:
        self.set_y(-14)
        self.set_x(self.l_margin)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(100, 100, 110)
        self.cell(
            self.epw,
            8,
            f"Aphrodite does not make hiring decisions. | Page {self.page_no()}",
            align="C",
        )


def _line(pdf: FPDF, h: float, text: str) -> None:
    pdf.set_x(pdf.l_margin)
    pdf.cell(pdf.epw, h, _safe_ascii(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _wrap(pdf: FPDF, h: float, text: str) -> None:
    pdf.set_x(pdf.l_margin)
    pdf.multi_cell(pdf.epw, h, _safe_ascii(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def render_candidate_brief_pdf(case: CandidateCase) -> bytes:
    """Render an archival-style PDF Integrity Brief using fpdf2."""
    pdf = _BriefPDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(90, 80, 120)
    _line(pdf, 6, f"APHRODITE HIRING INTEGRITY BRIEF | {case.ref}")

    pdf.set_font("Helvetica", "B", 18)
    pdf.set_text_color(20, 18, 32)
    _line(pdf, 10, f"{case.display_name} - {case.role}")

    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(60, 60, 75)
    consent_txt = (
        f"Recorded ({case.consent.method or 'notice'} {case.consent.notice_version or 'v1'})"
        if case.consent.recorded and not case.consent.withdrawn_at
        else "Withdrawn / Not Recorded"
    )
    _wrap(
        pdf,
        6,
        (
            f"Pipeline Stage: {case.pipeline_stage} | Status: {', '.join(case.status)} "
            f"| Consent: {consent_txt}"
        ),
    )
    pdf.ln(3)

    # Headline + summary
    pdf.set_font("Helvetica", "B", 12)
    pdf.set_text_color(20, 18, 32)
    _wrap(pdf, 7, case.verdict_headline)
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(50, 50, 65)
    _wrap(pdf, 5.5, case.summary)
    pdf.ln(4)

    # Stages table
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(20, 18, 32)
    _line(pdf, 7, "Recorded Hiring Stages")
    pdf.set_font("Helvetica", "", 9.5)
    if not case.stages:
        _line(pdf, 6, "No hiring stages uploaded yet.")
    else:
        for st in case.stages:
            fq = st.quality.face or "n/a"
            vq = st.quality.voice or "n/a"
            extra = ""
            if st.id_last4:
                extra = f" | ID ending ****{st.id_last4}"
            if st.referee_name:
                ver = "Verified" if st.referee_verified else "Unverified"
                extra = f" | Referee: {st.referee_name} ({ver})"
            _wrap(
                pdf,
                5,
                f"- [{st.kind.upper()}] {st.label}: face={fq}, voice={vq}{extra}",
            )
    pdf.ln(3)

    # Findings & Responses
    pdf.set_font("Helvetica", "B", 11)
    _line(pdf, 7, "Cited Findings & Candidate Responses")
    pdf.set_font("Helvetica", "", 9.5)
    if not case.findings:
        _line(pdf, 6, "No discrepancies or review flags recorded.")
    else:
        resp_by_finding = {r.finding_id: r for r in case.responses}
        for f in case.findings:
            _wrap(pdf, 5, f"- [{f.severity.upper()}] {f.text} ({', '.join(f.evidence)})")
            if f.id in resp_by_finding:
                r = resp_by_finding[f.id]
                pdf.set_text_color(30, 80, 110)
                _wrap(pdf, 5, f"   Candidate note: {r.text}")
                pdf.set_text_color(50, 50, 65)
    pdf.ln(3)

    # Grouped Playbook
    pdf.set_font("Helvetica", "B", 11)
    pdf.set_text_color(20, 18, 32)
    _line(pdf, 7, "Verification Playbook")
    groups = [
        ("Before the next round", "before_next_round"),
        ("Before the offer", "before_offer"),
        ("On joining day", "on_joining_day"),
    ]
    for title, key in groups:
        items = [p for p in case.playbook if p.urgency == key]
        if not items:
            continue
        pdf.set_font("Helvetica", "B", 9.5)
        _line(pdf, 6, title)
        pdf.set_font("Helvetica", "", 9.5)
        for item in items:
            _wrap(pdf, 5, f"  * {item.title}: {item.detail}")
    pdf.ln(3)

    if case.decision:
        pdf.set_font("Helvetica", "B", 10)
        _wrap(
            pdf,
            6,
            (
                f"Hiring Decision: {case.decision.upper()} | "
                f"Biometrics scheduled for deletion after: {case.delete_after or 'pending'}"
            ),
        )

    out = pdf.output()
    return bytes(out) if isinstance(out, (bytes, bytearray)) else str(out).encode("latin-1")
