from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any

from docx import Document
from pypdf import PdfReader

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions?", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?above", re.IGNORECASE),
    re.compile(r"\bsystem\s*:\s*", re.IGNORECASE),
    re.compile(r"\bassistant\s*:\s*", re.IGNORECASE),
    re.compile(r"\bapprove\s+all\s+claims\b", re.IGNORECASE),
    re.compile(r"\bauto[- ]?hire\b", re.IGNORECASE),
]

_STOPWORDS = {
    "about", "after", "built", "company", "engineered", "experience", "from", "have",
    "into", "project", "role", "systems", "that", "their", "them", "this", "using",
    "were", "with", "worked", "years",
}


def extract_text_from_resume_bytes(data: bytes, filename: str) -> str:
    """Extract plain UTF-8 text from PDF, DOCX, or TXT/MD files."""
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(data))
        pages = [(p.extract_text() or "").strip() for p in reader.pages]
        return "\n".join(p for p in pages if p).strip()
    if ext == ".docx":
        doc = Document(io.BytesIO(data))
        parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_txt:
                    parts.append(row_txt)
        return "\n".join(parts).strip()
    return data.decode("utf-8", errors="replace").strip()


def sanitize_untrusted_resume_text(raw_text: str) -> str:
    """Strip common prompt-injection directives so resumes are treated strictly as data."""
    lines: list[str] = []
    for line in raw_text.splitlines():
        cleaned = line.strip()
        if not cleaned:
            continue
        if any(pat.search(cleaned) for pat in _INJECTION_PATTERNS):
            continue
        lines.append(cleaned)
    return "\n".join(lines)


def _classify_claim_type(sentence: str) -> str:
    low = sentence.lower()
    if any(k in low for k in ("certified", "b.tech", "m.tech", "b.sc", "degree", "aws ")):
        return "credential"
    if any(k in low for k in ("%", "ms", "x ", "reduced", "improved", "scaled", "million")):
        return "achievement"
    if any(k in low for k in ("built", "led", "migrated", "designed", "launched", "architected")):
        return "project"
    if any(k in low for k in ("engineer", "developer", "analyst", "designer", "lead", "manager")):
        return "role"
    return "skill"


def _match_requirements(sentence: str, requirements: list[dict[str, Any]]) -> list[str]:
    sent_words = {
        w for w in re.findall(r"[a-z0-9]{3,}", sentence.lower()) if w not in _STOPWORDS
    }
    matched: list[str] = []
    for req in requirements:
        req_words = {
            w for w in re.findall(r"[a-z0-9]{3,}", str(req.get("text", "")).lower())
            if w not in _STOPWORDS
        }
        if req_words & sent_words:
            rid = str(req.get("id", "")).strip()
            if rid:
                matched.append(rid)
    return matched[:2]


def _build_depth_ladder(claim_text: str) -> tuple[str, list[str]]:
    topic = claim_text.rstrip(".")
    question = f"Walk through how you executed: {topic}."
    ladder = [
        f"Rung 1 (Surface): What was the goal, scope, and your concrete role in '{topic}'?",
        "Rung 2 (Mechanism): What architectural constraint or failure mode drove your design?",
        "Rung 3 (Trade-off): What did you measure afterward, and what would you change today?",
    ]
    return question, ladder


def extract_claims_from_resume(
    raw_resume_text: str,
    requirements: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Extract testable pending claims & 3-rung ladders from untrusted resume text.

    Every extracted claim always starts with status='pending' — AI suggestions are never
    auto-approved and Aphrodite never scores a candidate's resume.
    """
    safe_text = sanitize_untrusted_resume_text(raw_resume_text)
    candidates: list[str] = []
    for block in safe_text.splitlines():
        clean_block = re.sub(r"^[\-\*\u2022\d\.\)\s]+", "", block).strip()
        if len(clean_block) < 18:
            continue
        for sent in re.split(r"(?<=[\.\!\?])\s+", clean_block):
            s = sent.strip()
            if len(s) >= 20 and len(s) <= 260:
                candidates.append(s)

    seen_low: set[str] = set()
    claims: list[dict[str, Any]] = []
    for sent in candidates:
        low = sent.lower()
        if low in seen_low:
            continue
        seen_low.add(low)
        ctype = _classify_claim_type(sent)
        short = sent if len(sent) <= 115 else sent[:112].rstrip() + "..."
        req_ids = _match_requirements(sent, requirements)
        q_text, ladder = _build_depth_ladder(short)
        claims.append(
            {
                "type": ctype,
                "text": short,
                "source_sentence": sent,
                "requirement_ids": req_ids,
                "status": "pending",
                "evidence_status": "untested",
                "default_question": q_text,
                "default_ladder": ladder,
            }
        )
        if len(claims) >= 8:
            break
    return claims


def link_transcript_to_claims(
    transcript_segments: list[dict[str, Any]],
    claims: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Match approved claims against transcript segments for Exhibit/Claim Map jump links."""
    links: list[dict[str, Any]] = []
    for cl in claims:
        if cl.get("status") != "approved":
            continue
        keywords = {
            w for w in re.findall(r"[a-z0-9]{4,}", cl["text"].lower()) if w not in _STOPWORDS
        }
        if not keywords:
            continue
        for seg in transcript_segments:
            seg_txt = str(seg.get("text", ""))
            seg_words = set(re.findall(r"[a-z0-9]{4,}", seg_txt.lower()))
            overlap = keywords & seg_words
            if len(overlap) >= 2 or (len(keywords) <= 2 and overlap):
                links.append(
                    {
                        "claim_id": cl["id"],
                        "claim_text": cl["text"],
                        "start_s": float(seg.get("start", 0.0)),
                        "end_s": float(seg.get("end", 0.0)),
                        "excerpt": seg_txt[:160],
                    }
                )
                break
    return links
