from __future__ import annotations

import asyncio
import base64
import io
import json
import logging
import re
import shutil
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from ulid import ULID

from app.db.repository import utc_now_iso
from app.db.storage import restore, save
from app.detectors.audio_detection import score_audio_windows
from app.detectors.faces import extract_primary_face
from app.detectors.visual import score_visual
from app.errors import AppError
from app.forensics.transcription import transcribe_audio_file
from app.hiring.embeddings import (
    extract_face_embedding,
    extract_voice_embedding,
    pack_vector,
    unpack_vector,
)
from app.hiring.id_masking import (
    consume_pending_preview,
    mask_id_image_in_memory,
    preview_to_data_url,
)
from app.hiring.matching import compare_modality_vectors
from app.pipeline.media_io import normalize_audio_wav
from app.pipeline.video_pipeline import extract_video_audio, sample_video_frames
from app.studio.auth import StudioContext, require_role
from app.studio.doubt_engine import (
    evaluate_match_to_doubt,
    format_candidate_friendly_reason,
    raise_doubt_dedup,
)
from app.studio.proof_engine import (
    check_head_turn_yaw,
    check_spoken_phrase,
    generate_presence_phrase,
    recompute_case_proof_states,
)
from app.studio.security import hash_token

router = APIRouter(tags=["proof-room-ledger"])

MAX_ID_IMAGE_BYTES = 10 * 1024 * 1024


class IdMaskJsonRequest(BaseModel):
    doc_type: str = "aadhaar"
    image_b64: str
    manual_boxes_norm: list[list[float]] | None = None
    last4: str | None = None


class IdConfirmRequest(BaseModel):
    preview_id: str
    doc_type: str = "aadhaar"
    manual_boxes_norm: list[list[float]] | None = None
    last4: str | None = None


class ProofWaiveRequest(BaseModel):
    proof: str
    reason: str = Field(min_length=4)


async def _load_active_case_for_token(request: Request, token: str) -> dict[str, Any]:
    conn = request.app.state.studio_repo.conn
    crow = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.recipe_json
            FROM cases c
            JOIN roles r ON r.id = c.role_id
            WHERE c.passage_token_hash = ?
            """,
            (hash_token(token.strip()),),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="invalid_passage_token",
            message="This invitation could not be found.",
            hint="Contact the recruiter for a valid Passage link.",
            status_code=404,
        )
    return dict(crow)


async def _require_passage_consent(conn: Any, case_id: str) -> None:
    row = await (
        await conn.execute("SELECT withdrawn_at FROM case_consents WHERE case_id = ?", (case_id,))
    ).fetchone()
    if not row or row["withdrawn_at"] is not None:
        raise AppError(
            code="consent_required",
            message="Consent is required before uploading or processing Proof Room media.",
            hint="Complete the Consent Seal on the Invite page first.",
            status_code=403,
        )


async def _require_open_room(conn, case):
    await _require_passage_consent(conn, case["id"])
    progress = await (
        await conn.execute(
            "SELECT submitted_at FROM proof_room_progress WHERE case_id = ?", (case["id"],)
        )
    ).fetchone()
    if case["closed_at"] or (progress and progress["submitted_at"]):
        raise AppError(
            code="room_closed",
            message="This application has already been submitted.",
            hint="Open application progress to see the saved evidence.",
            status_code=409,
        )


def _decode_b64_image(raw_b64: str) -> bytes:
    payload = raw_b64.split(",", 1)[-1].strip()
    data = base64.b64decode(payload, validate=False)
    if not data or len(data) > MAX_ID_IMAGE_BYTES:
        raise AppError(
            code="invalid_image",
            message="ID image is empty or exceeds the 10 MB memory limit.",
            hint="Capture or upload a standard Aadhaar or PAN photo.",
            status_code=400,
        )
    return data


@router.get("/p/{token}/presence-phrase")
async def get_presence_phrase(request: Request, token: str):
    await _load_active_case_for_token(request, token)
    return {"phrase": generate_presence_phrase()}


IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".ogg", ".opus", ".aac", ".flac"}


async def _check_cross_case_doppelganger(
    *,
    conn: Any,
    case: dict[str, Any],
    ev_id: str,
    face_vec: Any,
    face_q: str,
    doppelganger_threshold: float,
) -> tuple[dict[str, Any] | None, str | None]:
    if face_vec is None or face_q != "good":
        return None, None
    import numpy as np

    other_rows = await (
        await conn.execute(
            """
            SELECT e.case_id, e.evidence_id, e.vector_blob, c.ref AS other_ref,
                   c.candidate_name AS other_name
            FROM case_embeddings e
            JOIN cases c ON c.id = e.case_id
            WHERE c.workspace_id = ? AND e.case_id != ?
              AND e.modality = 'face' AND e.quality = 'good'
              AND c.closed_at IS NULL
            """,
            (case["workspace_id"], case["id"]),
        )
    ).fetchall()

    for orow in other_rows:
        ovec = unpack_vector(orow["vector_blob"])
        cos = float(np.dot(face_vec, ovec))
        if cos >= doppelganger_threshold:
            other_eid = orow["evidence_id"] or ""
            ev_list = [eid for eid in (ev_id, other_eid) if eid]
            reason = (
                f"Face signal closely matches active case {orow['other_ref']} "
                f"({round(cos * 100)}% similarity)."
            )
            did = await raise_doubt_dedup(
                conn,
                case_id=case["id"],
                workspace_id=case["workspace_id"],
                doubt_type="identity_shared",
                raised_by="cross_case_matcher",
                evidence_ids=ev_list,
                reason=reason,
            )
            doubt_obj = {"id": did, "type": "identity_shared", "reason": reason} if did else None
            warn = (
                f"Face closely matches another candidate in this workspace "
                f"({orow['other_ref']}, {round(cos * 100)}% similarity)."
            )
            return doubt_obj, warn
    return None, None


async def _compare_and_flag_modalities(
    *,
    conn: Any,
    case: dict[str, Any],
    ev_id: str,
    label: str,
    face_vec: Any,
    face_q: str,
    voice_vec: Any,
    voice_q: str,
    t_cfg: dict[str, Any],
    now: str,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    """Compare new embeddings against best prior evidence (preferring good-quality anchors)."""
    prev_rows = await (
        await conn.execute(
            """
            SELECT e.evidence_id, e.modality, e.vector_blob, e.quality, ev.kind
            FROM case_embeddings e
            JOIN evidence ev ON ev.id = e.evidence_id
            WHERE e.case_id = ? AND e.evidence_id != ?
            ORDER BY CASE WHEN e.quality = 'good' THEN 0 ELSE 1 END,
                     CASE WHEN ev.kind IN ('identity_anchor', 'selfie') THEN 0 ELSE 1 END,
                     ev.created_at ASC
            """,
            (case["id"], ev_id),
        )
    ).fetchall()

    comparisons_out: list[dict[str, Any]] = []
    raised_doubts: list[dict[str, Any]] = []
    warnings: list[str] = []

    for mod, new_vec, new_q, m_th, mm_th in (
        (
            "face",
            face_vec,
            face_q,
            float(t_cfg.get("face_match", 0.75)),
            float(t_cfg.get("face_mismatch", 0.55)),
        ),
        (
            "voice",
            voice_vec,
            voice_q,
            float(t_cfg.get("voice_match", 0.70)),
            float(t_cfg.get("voice_mismatch", 0.45)),
        ),
    ):
        if new_vec is None:
            continue
        target = next((r for r in prev_rows if r["modality"] == mod), None)
        if target is None:
            continue
        other_vec = unpack_vector(target["vector_blob"])
        res = compare_modality_vectors(other_vec, new_vec, target["quality"], new_q, m_th, mm_th)
        if res is None:
            continue

        await conn.execute(
            """
            INSERT INTO case_comparisons (
                id, case_id, evidence_a_id, evidence_b_id, modality,
                similarity, band, quality_note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(ULID()),
                case["id"],
                target["evidence_id"],
                ev_id,
                mod,
                res.similarity,
                res.band,
                res.quality_note or "",
                now,
            ),
        )
        comparisons_out.append(
            {
                "modality": mod,
                "against_kind": target["kind"],
                "similarity": res.similarity,
                "band": res.band,
                "quality_note": res.quality_note,
            }
        )
        doubt_hit = evaluate_match_to_doubt(
            modality=mod,
            band=res.band,
            similarity=res.similarity,
            against_anchor=target["kind"] in ("identity_anchor", "selfie"),
            step_label=label,
        )
        if doubt_hit is not None:
            did = await raise_doubt_dedup(
                conn,
                case_id=case["id"],
                workspace_id=case["workspace_id"],
                doubt_type=doubt_hit[0],
                raised_by=f"{mod}_matcher",
                evidence_ids=[target["evidence_id"], ev_id],
                reason=doubt_hit[1],
            )
            if did:
                raised_doubts.append({"id": did, "type": doubt_hit[0], "reason": doubt_hit[1]})
        if res.band == "mismatch":
            sim_pct = f"{round((res.similarity or 0.0) * 100)}%"
            warnings.append(
                f"{mod.title()} mismatch detected ({sim_pct} similarity vs prior "
                f"{target['kind'].replace('_', ' ')}) — flagged for review."
            )
        elif res.band == "review" and res.similarity is not None:
            sim_pct = f"{round(res.similarity * 100)}%"
            warnings.append(
                f"{mod.title()} comparison needs review ({sim_pct} similarity; "
                f"{res.quality_note or 'borderline match'})."
            )

    return comparisons_out, raised_doubts, warnings


@router.post("/p/{token}/id/mask")
async def mask_id_preview(request: Request, token: str, body: IdMaskJsonRequest):
    """Receive ID card image in memory ONLY (JSON/b64 never spools to disk), mask & verify."""
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    await _require_open_room(conn, case)

    if body.doc_type not in ("aadhaar", "pan"):
        raise AppError(
            code="unsupported_id_type",
            message="Accepted ID documents are Aadhaar card or PAN card.",
            hint="Choose Aadhaar or PAN.",
            status_code=400,
        )

    raw_bytes = _decode_b64_image(body.image_b64)
    try:
        with Image.open(io.BytesIO(raw_bytes)) as photo:
            if photo.width * photo.height > 24_000_000:
                raise ValueError("Image too large")
            if max(photo.size) > 1800:
                photo.draft("RGB", (1800, 1800))
                photo.thumbnail((1800, 1800))
                buf = io.BytesIO()
                ImageOps.exif_transpose(photo).convert("RGB").save(buf, format="PNG")
                raw_bytes = buf.getvalue()
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise AppError(
            code="invalid_image",
            message="Could not read the ID photo.",
            hint="Choose a JPEG or PNG up to 24 megapixels.",
            status_code=400,
        ) from exc
    registry = request.app.state.registry
    settings = request.app.state.settings

    # Check visual synthetic detector on original RAM image cleanly
    detector_flags: list[dict[str, Any]] = []
    try:
        with Image.open(io.BytesIO(raw_bytes)) as im:
            vis = await asyncio.to_thread(
                score_visual, [im.convert("RGB")], registry, settings.synthetic_threshold
            )
        for d in vis.detectors:
            detector_flags.append({"id": d.id, "flagged": bool(d.flagged), "score": d.raw_score})
    except Exception:
        pass

    try:
        prv = await asyncio.to_thread(
            mask_id_image_in_memory,
            case_id=case["id"],
            doc_type=body.doc_type,
            image_bytes=raw_bytes,
            manual_boxes_norm=body.manual_boxes_norm,
            last4_override=body.last4,
            detector_flags=detector_flags,
        )
    except ValueError as exc:
        raise AppError(
            code="invalid_image",
            message=str(exc),
            hint="Upload a clear JPEG or PNG photo of your ID card.",
            status_code=400,
        ) from exc

    # Explicitly wipe raw_bytes reference so only masked preview exists in RAM
    del raw_bytes

    face_detected = False
    try:
        with Image.open(io.BytesIO(prv.masked_png_bytes)) as masked_im:
            ext = await asyncio.to_thread(
                extract_primary_face, masked_im.convert("RGB"), registry.face_landmarker
            )
            face_detected = bool(ext.face_found and ext.face_box and ext.face_box[2] >= 24)
    except Exception:
        face_detected = False

    warnings = list(prv.validation_warnings)
    if not face_detected:
        warnings.append(
            "No face portrait detected on this ID image — upload a clear front photo "
            "of your ID showing your face."
        )
    flagged_dets = [d for d in prv.detector_flags if d.get("flagged")]
    if flagged_dets:
        names = ", ".join(d["id"] for d in flagged_dets)
        warnings.append(f"Visual examiner flagged this ID image ({names}) for review.")

    return {
        "preview_id": prv.preview_id,
        "doc_type": prv.doc_type,
        "preview_data_url": preview_to_data_url(prv.masked_png_bytes),
        "last4": prv.last4,
        "mask_method": prv.mask_method,
        "mask_verified": prv.mask_verified,
        "doc_recognized": prv.doc_recognized,
        "face_detected": face_detected,
        "warnings": warnings,
        "boxes_norm": prv.boxes_norm,
        "detectors": prv.detector_flags,
    }


@router.post("/p/{token}/id/confirm")
async def confirm_masked_id(request: Request, token: str, body: IdConfirmRequest):
    """Save ONLY the confirmed, verified masked copy + last 4 digits; extract face anchor."""
    case = await _load_active_case_for_token(request, token)
    studio_repo = request.app.state.studio_repo
    conn = studio_repo.conn
    settings = request.app.state.settings
    registry = request.app.state.registry
    await _require_open_room(conn, case)

    prv = consume_pending_preview(body.preview_id, case["id"])
    if prv is None:
        raise AppError(
            code="preview_expired",
            message="ID masking preview expired or does not exist.",
            hint="Re-upload your ID card photo to generate a fresh masked preview.",
            status_code=400,
        )

    final_bytes = prv.masked_png_bytes
    final_verified = prv.mask_verified
    final_recognized = prv.doc_recognized
    final_method = prv.mask_method
    final_last4 = (body.last4 or prv.last4)[-4:] if (body.last4 or prv.last4) else "----"
    warnings = list(prv.validation_warnings)

    # Apply any manual adjustment boxes drawn by the candidate & re-verify in RAM
    if body.manual_boxes_norm:
        adjusted = await asyncio.to_thread(
            mask_id_image_in_memory,
            case_id=case["id"],
            doc_type=prv.doc_type,
            image_bytes=prv.masked_png_bytes,
            manual_boxes_norm=body.manual_boxes_norm,
            last4_override=final_last4,
            detector_flags=prv.detector_flags,
        )
        # Drop freshly stored copy immediately
        consume_pending_preview(adjusted.preview_id, case["id"])
        final_bytes = adjusted.masked_png_bytes
        final_verified = adjusted.mask_verified
        final_recognized = final_recognized or adjusted.doc_recognized
        final_method = "manual"
        warnings = list(adjusted.validation_warnings)

    if prv.doc_type == "aadhaar" and not final_verified:
        raise AppError(
            code="mask_verification_failed",
            message="We could still read part of the Aadhaar number or QR code.",
            hint="Draw black bars over any remaining digits/QR or switch to PAN card.",
            status_code=400,
        )

    id_dir = settings.studio_dir / "cases" / case["id"] / "id"
    id_dir.mkdir(parents=True, exist_ok=True)
    saved_path = id_dir / "masked_id.png"
    saved_path.write_bytes(final_bytes)
    await save(conn, saved_path)

    doc_id = f"iddoc-{str(ULID()).lower()}"
    ev_id = f"ev-{str(ULID()).lower()}"
    now = utc_now_iso()

    await conn.execute("DELETE FROM id_documents WHERE case_id = ?", (case["id"],))
    await conn.execute(
        """
        INSERT INTO id_documents (
            id, case_id, type, masked_image_path, last4, mask_method, mask_verified, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            doc_id,
            case["id"],
            prv.doc_type,
            str(saved_path),
            final_last4,
            final_method,
            1 if final_verified else 0,
            now,
        ),
    )

    # Extract ID face embedding with ID-friendly portrait thresholds
    with Image.open(io.BytesIO(final_bytes)) as im:
        rgb_im = im.convert("RGB")
        embedder = await asyncio.to_thread(registry.ensure_face_embedder)
        face_res = await asyncio.to_thread(
            extract_face_embedding,
            [rgb_im],
            embedder,
            registry.device,
            registry.face_landmarker,
            32,
            15.0,
        )

    await conn.execute(
        """
        INSERT INTO evidence (
            id, case_id, kind, label, proof, step, media_path, quality_json,
            detectors_json, captured_at, captured_by, created_at
        ) VALUES (?, ?, 'identity_anchor', ?, 'identity', 'anchor', ?, ?, ?, ?, ?, ?)
        """,
        (
            ev_id,
            case["id"],
            f"Masked {prv.doc_type.upper()} (•••• {final_last4})",
            f"/api/cases/{case['id']}/media/id/masked_id.png",
            json.dumps(
                {
                    "face": face_res.quality.status,
                    "doc_recognized": final_recognized,
                    "face_reason": face_res.quality.reason,
                }
            ),
            json.dumps(prv.detector_flags),
            now,
            case["candidate_email"],
            now,
        ),
    )

    raised_doubts: list[dict[str, Any]] = []
    if face_res.vector is not None:
        await conn.execute(
            """
            INSERT INTO case_embeddings (
                id, case_id, evidence_id, modality, vector_blob, quality,
                frames_used, model_name, created_at
            ) VALUES (?, ?, ?, 'face', ?, ?, ?, 'InceptionResnetV1-vggface2', ?)
            """,
            (
                str(ULID()),
                case["id"],
                ev_id,
                pack_vector(face_res.vector),
                face_res.quality.status,
                face_res.quality.frames_used,
                now,
            ),
        )
        t_cfg = settings.hiring_config.get("thresholds", {})
        _comps, r_doubts, c_warns = await _compare_and_flag_modalities(
            conn=conn,
            case=case,
            ev_id=ev_id,
            label=f"Masked {prv.doc_type.upper()}",
            face_vec=face_res.vector,
            face_q=face_res.quality.status,
            voice_vec=None,
            voice_q="unavailable",
            t_cfg=t_cfg,
            now=now,
        )
        raised_doubts.extend(r_doubts)
        warnings.extend(c_warns)
        d_obj, d_warn = await _check_cross_case_doppelganger(
            conn=conn,
            case=case,
            ev_id=ev_id,
            face_vec=face_res.vector,
            face_q=face_res.quality.status,
            doppelganger_threshold=float(t_cfg.get("doppelganger_match", 0.72)),
        )
        if d_obj:
            raised_doubts.append(d_obj)
        if d_warn:
            warnings.append(d_warn)
    elif face_res.quality.reason == "embedder_not_loaded":
        warnings.append("Masked ID saved. Face matching requires human review.")
    else:
        warnings.append(
            f"No usable face portrait detected on ID card ({face_res.quality.reason or 'no_face'})"
            " — selfie matching cannot rely on this ID image."
        )

    if not final_recognized:
        reason = (
            f"Confirmed {prv.doc_type.upper()} upload did not contain recognizable "
            f"{prv.doc_type.upper()} fields and requires human review."
        )
        did = await raise_doubt_dedup(
            conn,
            case_id=case["id"],
            workspace_id=case["workspace_id"],
            doubt_type="identity_anchor_mismatch",
            raised_by="id_doc_checker",
            evidence_ids=[ev_id],
            reason=reason,
        )
        if did:
            raised_doubts.append({"id": did, "type": "identity_anchor_mismatch", "reason": reason})

    if any(d.get("flagged") for d in prv.detector_flags):
        flagged_names = ", ".join(d["id"] for d in prv.detector_flags if d.get("flagged"))
        reason = f"ID document check flagged {flagged_names} for human review."
        did = await raise_doubt_dedup(
            conn,
            case_id=case["id"],
            workspace_id=case["workspace_id"],
            doubt_type="presence_synthetic",
            raised_by="synthetic_examiner",
            evidence_ids=[ev_id],
            reason=reason,
        )
        if did:
            raised_doubts.append({"id": did, "type": "presence_synthetic", "reason": reason})
        warnings.append(f"Visual examiner flagged this ID upload ({flagged_names}).")

    await studio_repo.write_audit(
        workspace_id=case["workspace_id"],
        case_id=case["id"],
        actor=case["candidate_email"],
        action="id_anchor_confirmed",
        target=f"{prv.doc_type}:****{final_last4}",
    )
    proof_state = await recompute_case_proof_states(conn, case["id"])
    return {
        "saved": True,
        "doc_id": doc_id,
        "evidence_id": ev_id,
        "last4": final_last4,
        "mask_verified": final_verified,
        "doc_recognized": final_recognized,
        "face_detected": face_res.vector is not None,
        "warnings": warnings,
        "doubts": raised_doubts,
        "proof_state": proof_state.model_dump(),
    }


async def process_case_media_evidence(
    *,
    conn: Any,
    settings: Any,
    registry: Any,
    case: dict[str, Any],
    ev_id: str,
    step: str,
    kind: str,
    label: str,
    proof: str,
    file_path: Path,
    captured_by: str,
    expected_phrase: str | None = None,
) -> dict[str, Any]:
    """Run sensors, presence check, and anchor-first identity match on uploaded evidence."""
    ev_dir = file_path.parent
    ext = file_path.suffix.lower()
    is_image = ext in IMAGE_EXTS
    is_audio = ext in AUDIO_EXTS

    images: list[Image.Image] = []
    wav_path: Path | None = None

    if is_image:
        try:
            with Image.open(file_path) as im:
                im.thumbnail((1280, 1280))
                images.append(im.convert("RGB"))
        except Exception as exc:
            raise AppError(
                code="invalid_image",
                message="Uploaded image could not be decoded.",
                hint="Upload a valid PNG, JPG, or WEBP photo.",
                status_code=400,
            ) from exc
    elif is_audio:
        try:
            wav_path = await asyncio.to_thread(normalize_audio_wav, file_path, ev_dir / "audio.wav")
        except Exception:
            wav_path = None
    else:
        sampled = await asyncio.to_thread(
            sample_video_frames,
            file_path,
            ev_dir / "_sampled",
            16,
            registry.face_landmarker,
            disk_backed=True,
        )
        for frame in sampled:
            image = frame.image
            image.thumbnail((640, 640))
            images.append(image)
        wav_path = await asyncio.to_thread(extract_video_audio, file_path, ev_dir / "audio.wav")

    q_cfg = settings.hiring_config.get("quality", {})
    t_cfg = settings.hiring_config.get("thresholds", {})
    detectors: list[dict[str, Any]] = []
    quality: dict[str, Any] = {}
    turns: list[dict[str, Any]] = []
    warnings: list[str] = []
    raised_doubts: list[dict[str, Any]] = []
    now = utc_now_iso()

    # Visual detector + Face embedding
    face_vec = None
    face_q = "unavailable"
    face_reason: str | None = None
    if images:
        vis = await asyncio.to_thread(score_visual, images, registry, settings.synthetic_threshold)
        for d in vis.detectors:
            detectors.append({"id": d.id, "flagged": bool(d.flagged), "score": d.raw_score})
            if d.flagged:
                warnings.append(
                    "Visual examiner flagged possible AI/synthetic media "
                    f"({d.id}: {round((d.raw_score or 0) * 100)}%)."
                )
        f_emb = await asyncio.to_thread(registry.ensure_face_embedder)
        f_res = await asyncio.to_thread(
            extract_face_embedding,
            images,
            f_emb,
            registry.device,
            registry.face_landmarker,
            int(q_cfg.get("min_face_width_px", 80)),
            float(q_cfg.get("min_blur_variance", 40.0)),
        )
        face_vec = f_res.vector
        face_q = f_res.quality.status
        face_reason = f_res.quality.reason
        quality["face"] = face_q
        quality["face_detail"] = f_res.quality.model_dump()
        if face_vec is None:
            if face_reason == "embedder_not_loaded":
                warnings.append("Image saved. Face matching requires human review.")
            elif face_reason == "multiple_faces":
                warnings.append("Multiple faces detected — only the candidate should appear.")
            elif face_reason == "no_face":
                warnings.append(
                    "No face detected in this upload — upload a clear front-facing photo or video."
                )
            elif face_reason in ("too_small", "too_blurry", "off_angle"):
                warnings.append(
                    f"Face capture issue ({face_reason.replace('_', ' ')}) — "
                    "try closer, clearer lighting."
                )

    # Audio detector + Voice embedding + Transcript
    voice_vec = None
    voice_q = "unavailable"
    transcript_text = ""
    base_min_speech = float(q_cfg.get("min_speech_seconds", 3.0))
    step_min_speech = (
        min(base_min_speech, 2.5) if kind in ("presence_phrase", "presence") else base_min_speech
    )
    if wav_path is not None and wav_path.exists():
        v_rep = None
        if registry.compact is not None:
            v_rep = await asyncio.to_thread(registry.compact.audio, wav_path)
        elif registry.audio_model is not None:
            labels = settings.audio_labels
            v_rep = await asyncio.to_thread(
                score_audio_windows,
                wav_path,
                registry.audio_model,
                registry.audio_processor,
                registry.device,
                int(labels.get("real_index", 0)),
                int(labels.get("fake_index", 1)),
            )
        if v_rep is not None and v_rep.status == "ok" and v_rep.score is not None:
            v_flagged = bool(v_rep.score >= 0.75)
            detectors.append(
                {
                    "id": "voice_detector",
                    "flagged": v_flagged,
                    "score": v_rep.score,
                }
            )
            if v_flagged:
                warnings.append(
                    f"Audio examiner flagged synthetic/cloned speech ({round(v_rep.score * 100)}%)."
                )
        v_emb = await asyncio.to_thread(registry.ensure_voice_embedder)
        v_res = await asyncio.to_thread(
            extract_voice_embedding,
            wav_path,
            v_emb,
            step_min_speech,
        )
        voice_vec = v_res.candidate_vector
        voice_q = v_res.quality.status
        quality["voice"] = voice_q
        quality["candidate_speech_s"] = v_res.quality.candidate_speech_s
        turns = [t.model_dump() for t in v_res.turns]
        if v_res.quality.reason == "embedder_not_loaded":
            warnings.append("Recording saved. Speaker matching requires human review.")
        elif voice_vec is None:
            warnings.append("No clear speech detected in the audio track.")
        elif voice_q == "low_quality":
            warnings.append(
                f"Short speech sample ({v_res.quality.candidate_speech_s:.1f}s) — "
                "speak a bit longer for stronger voice matching."
            )
        if expected_phrase:
            tr = await asyncio.to_thread(transcribe_audio_file, wav_path, registry, settings)
            transcript_text = " ".join(s.text for s in (tr.segments or []))
    elif kind in ("presence_phrase", "presence"):
        warnings.append("No readable audio track found in your presence recording.")

    if kind in ("screening", "screening_question", "work_sample") and is_image:
        warnings.append(
            "Image uploaded for screening — upload a video or audio walkthrough "
            "so your voice and explanation can be verified."
        )

    # Presence check if step == presence
    presence_ok = True
    if kind in ("presence_phrase", "presence_headturn", "presence"):
        phrase_ok = True
        yaw_ok = True
        if kind in ("presence_phrase", "presence") and expected_phrase:
            if not transcript_text:
                if registry.compact and settings.transcription_backend == "off" and wav_path:
                    quality["manual_review"] = True
                quality["phrase_recall"] = 0.0
                quality["transcript"] = ""
                phrase_ok = False
                warnings.append(
                    "Phrase saved for human review. Transcription is unavailable."
                    if settings.transcription_backend == "off"
                    else "Could not recognize the phrase. Please check your recording."
                )
            else:
                phrase_ok, recall = check_spoken_phrase(expected_phrase, transcript_text)
                quality["phrase_recall"] = recall
                quality["transcript"] = transcript_text
                if not phrase_ok:
                    warnings.append(
                        f'Spoken words ("{transcript_text}") did not match required '
                        f'phrase ("{expected_phrase}").'
                    )
        if kind == "presence_headturn" or (kind in ("presence_phrase", "presence") and images):
            if len(images) < 2:
                quality["yaw_delta"] = 0.0
                yaw_ok = False
                warnings.append(
                    "Video too short for head-turn verification — record 3–10s "
                    "turning your head gently left then right."
                )
            elif registry.face_landmarker is not None:
                yaw_ok, yaw_delta = check_head_turn_yaw(images, registry.face_landmarker)
                quality["yaw_delta"] = yaw_delta
                if not yaw_ok:
                    warnings.append(
                        f"Head turn not detected (yaw movement {yaw_delta:.2f} < 0.10) "
                        "or face missing across video frames."
                    )
            else:
                yaw_ok = False
                quality["manual_review"] = True
                warnings.append("Head-turn recording saved for human review.")
        presence_ok = phrase_ok and yaw_ok

    await save(conn, file_path)
    rel_media = f"/api/cases/{case['id']}/media/{ev_id}/{file_path.name}"
    await conn.execute(
        """
        INSERT INTO evidence (
            id, case_id, kind, label, proof, step, media_path, quality_json,
            detectors_json, speaker_turns_json, captured_at, captured_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            ev_id,
            case["id"],
            kind,
            label,
            proof,
            step,
            rel_media,
            json.dumps(quality),
            json.dumps(detectors),
            json.dumps(turns),
            now,
            captured_by,
            now,
        ),
    )

    for mod, vec, q_val in (("face", face_vec, face_q), ("voice", voice_vec, voice_q)):
        if vec is not None:
            await conn.execute(
                """
                INSERT INTO case_embeddings (
                    id, case_id, evidence_id, modality, vector_blob, quality,
                    model_name, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(ULID()),
                    case["id"],
                    ev_id,
                    mod,
                    pack_vector(vec),
                    q_val,
                    "InceptionResnetV1-vggface2" if mod == "face" else "speechbrain-ecapa-voxceleb",
                    now,
                ),
            )

    comparisons_out, comp_doubts, comp_warns = await _compare_and_flag_modalities(
        conn=conn,
        case=case,
        ev_id=ev_id,
        label=label,
        face_vec=face_vec,
        face_q=face_q,
        voice_vec=voice_vec,
        voice_q=voice_q,
        t_cfg=t_cfg,
        now=now,
    )
    raised_doubts.extend(comp_doubts)
    warnings.extend(comp_warns)

    # Cross-case doppelganger check within the same workspace (§8.9)
    d_obj, d_warn = await _check_cross_case_doppelganger(
        conn=conn,
        case=case,
        ev_id=ev_id,
        face_vec=face_vec,
        face_q=face_q,
        doppelganger_threshold=float(t_cfg.get("doppelganger_match", 0.72)),
    )
    if d_obj:
        raised_doubts.append(d_obj)
    if d_warn:
        warnings.append(d_warn)

    if any(d.get("flagged") for d in detectors):
        flagged_names = ", ".join(d["id"] for d in detectors if d.get("flagged"))
        reason = f"Detector check in '{label}' flagged {flagged_names} for human review."
        did = await raise_doubt_dedup(
            conn,
            case_id=case["id"],
            workspace_id=case["workspace_id"],
            doubt_type="presence_synthetic",
            raised_by="synthetic_examiner",
            evidence_ids=[ev_id],
            reason=reason,
        )
        if did:
            raised_doubts.append({"id": did, "type": "presence_synthetic", "reason": reason})

    if not presence_ok and not quality.get("manual_review"):
        reason = f"Presence phrase or head turn in '{label}' could not be verified."
        did = await raise_doubt_dedup(
            conn,
            case_id=case["id"],
            workspace_id=case["workspace_id"],
            doubt_type="presence_failed",
            raised_by="presence_checker",
            evidence_ids=[ev_id],
            reason=reason,
        )
        if did:
            raised_doubts.append({"id": did, "type": "presence_failed", "reason": reason})

    proof_state = await recompute_case_proof_states(conn, case["id"])
    verified = (
        not warnings
        and not raised_doubts
        and not any(d.get("flagged") for d in detectors)
        and presence_ok
    )
    return {
        "evidence_id": ev_id,
        "quality": quality,
        "detectors": detectors,
        "comparisons": comparisons_out,
        "doubts": raised_doubts,
        "warnings": warnings,
        "verified": verified,
        "proof_state": proof_state.model_dump(),
    }


def _room_requirements(case: dict[str, Any]) -> list[str]:
    recipe = json.loads(case["recipe_json"] or "{}")
    kinds = {b["type"] for st in recipe.get("steps", []) for b in st.get("blocks", [])}
    required = []
    if not kinds or "identity_anchor" in kinds:
        required.extend(["identity_anchor", "selfie"])
    if not kinds or kinds.intersection({"presence_phrase", "presence_headturn"}):
        required.extend(["presence_phrase", "presence_headturn"])
    if not kinds or kinds.intersection({"screening_question", "work_sample", "screening"}):
        required.append("screening")
    return required


async def _room_progress(conn, case):
    progress = await (
        await conn.execute(
            "SELECT started_at, submitted_at FROM proof_room_progress WHERE case_id = ?",
            (case["id"],),
        )
    ).fetchone()
    rows = await (
        await conn.execute(
            "SELECT DISTINCT kind FROM evidence WHERE case_id = ? "
            "AND step IN ('anchor', 'selfie', 'presence', 'screening')",
            (case["id"],),
        )
    ).fetchall()
    saved = {r["kind"] for r in rows}
    required = _room_requirements(case)
    return {
        "started": bool(progress or saved),
        "submitted": bool(progress and progress["submitted_at"]),
        "required": required,
        "saved": sorted(saved),
        "missing": [k for k in required if k not in saved],
    }


@router.post("/p/{token}/room/start")
async def start_room(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    await _require_open_room(conn, case)
    await conn.execute(
        "INSERT INTO proof_room_progress(case_id, started_at) VALUES (?, ?) "
        "ON CONFLICT(case_id) DO NOTHING",
        (case["id"], utc_now_iso()),
    )
    await conn.commit()
    return await _room_progress(conn, case)


@router.post("/p/{token}/room/submit")
async def submit_room(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    repo = request.app.state.studio_repo
    conn = repo.conn
    await _require_passage_consent(conn, case["id"])
    progress = await _room_progress(conn, case)
    if progress["submitted"]:
        return progress
    if progress["missing"]:
        raise AppError(
            code="room_incomplete",
            message="Some uploads have not been saved.",
            hint="Finish the missing uploads before submitting.",
            status_code=409,
        )
    if case["stage"] != "proof_room" or case["closed_at"]:
        raise AppError(
            code="room_closed",
            message="This application is no longer collecting proof.",
            hint="Check your application progress.",
            status_code=409,
        )
    now = utc_now_iso()
    saved = await conn.execute(
        """INSERT INTO proof_room_progress(case_id, started_at, submitted_at) VALUES (?, ?, ?)
           ON CONFLICT(case_id) DO UPDATE SET submitted_at = excluded.submitted_at
           WHERE proof_room_progress.submitted_at IS NULL""",
        (case["id"], now, now),
    )
    if saved.rowcount:
        await conn.execute(
            "UPDATE cases SET stage = 'screen' WHERE id = ? AND stage = 'proof_room'",
            (case["id"],),
        )
        await repo.write_audit(
            workspace_id=case["workspace_id"],
            case_id=case["id"],
            actor=case["candidate_email"],
            action="proof_room_submitted",
        )
    await conn.commit()
    return await _room_progress(conn, case)


def _upload_result(task):
    if not task.done():
        return JSONResponse({"complete": False, "processing": True}, status_code=202)
    result = task.result()
    if isinstance(result, AppError):
        raise result
    return result


@router.get("/p/{token}/uploads/{upload_id}")
async def get_upload_status(request: Request, token: str, upload_id: str):
    case = await _load_active_case_for_token(request, token)
    await _require_passage_consent(request.app.state.studio_repo.conn, case["id"])
    task = request.app.state.proof_uploads.get((case["id"], upload_id))
    if task is None:
        raise AppError(
            "upload_missing", "Upload interrupted. Check your saved steps and retry this file.",
            status_code=404,
        )
    return _upload_result(task)


@router.post("/p/{token}/room/{step}", status_code=201)
async def upload_proof_room_step(
    request: Request,
    token: str,
    step: str,
    file: UploadFile = File(...),
    kind: str = Form(default="presence_phrase"),
    label: str | None = Form(default=None),
    phrase: str | None = Form(default=None),
    upload_id: str | None = Form(default=None),
    background: bool = Form(default=False),
    chunk_index: int = Form(default=0),
    total_chunks: int = Form(default=1),
):
    """Chunked/resumable upload for Proof Room steps (selfie, presence, screening)."""
    case = await _load_active_case_for_token(request, token)
    studio_repo = request.app.state.studio_repo
    conn = studio_repo.conn
    settings = request.app.state.settings
    registry = request.app.state.registry
    await _require_open_room(conn, case)

    allowed = {
        "selfie": {"selfie"},
        "presence": {"presence_phrase", "presence_headturn", "presence"},
        "screening": {"screening", "screening_question", "work_sample"},
    }
    if (
        kind == "presence_phrase"
        and not (phrase or "").strip()
        and step == "presence"
        and Path(file.filename or "").suffix.lower() not in IMAGE_EXTS
    ):
        raise AppError(
            code="missing_phrase",
            message="Wait for the spoken phrase to load.",
            hint="Reload the phrase and record it again.",
            status_code=400,
        )
    if kind not in allowed.get(step, set()):
        raise AppError(
            code="invalid_step",
            message="Invalid verification upload.",
            hint="Use the matching upload field.",
            status_code=400,
        )
    if not 0 <= chunk_index < total_chunks <= 300 or (
        (total_chunks > 1 or background)
        and not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", upload_id or "")
    ):
        raise AppError(
            code="invalid_chunk",
            message="Invalid upload part.",
            hint="Choose the file again.",
            status_code=400,
        )
    jobs = request.app.state.proof_uploads
    key = (case["id"], upload_id)
    if background and key in jobs:
        return _upload_result(jobs[key])
    orig_name = Path(file.filename or f"{step}.webm").name
    ext = Path(orig_name).suffix.lower()

    if chunk_index == 0:
        if (step == "selfie" or kind == "selfie") and ext in AUDIO_EXTS:
            raise AppError(
                code="wrong_media_type",
                message=(
                    "Selfie requires a photo or video of your face — audio files are not accepted."
                ),
                hint="Upload a PNG/JPG/WEBP photo or short video.",
                status_code=400,
            )
        if step == "presence" or kind in ("presence_phrase", "presence_headturn", "presence"):
            if ext in IMAGE_EXTS:
                raise AppError(
                    code="wrong_media_type",
                    message=(
                        "Presence verification requires a video or audio recording — "
                        "a static image cannot prove live presence."
                    ),
                    hint="Upload a video or audio clip instead of a photo.",
                    status_code=400,
                )
            if kind == "presence_headturn" and ext in AUDIO_EXTS:
                raise AppError(
                    code="wrong_media_type",
                    message=(
                        "Head-turn check requires a video showing you turning your head "
                        "left then right — audio-only cannot verify head movement."
                    ),
                    hint="Upload a short MP4 or WebM video.",
                    status_code=400,
                )

    if total_chunks > 1 and file.size and file.size > 2 * 1024 * 1024:
        raise AppError(
            code="too_large",
            message="This upload part exceeds 2 MB.",
            hint="Retry the upload from the verification page.",
            status_code=413,
        )
    if not file.size:
        raise AppError(
            code="empty_file",
            message="Uploaded chunk is empty.",
            hint="Record audio or video before submitting.",
            status_code=400,
        )

    # Handle chunk assembly when total_chunks > 1
    if total_chunks > 1:
        uid = upload_id or str(ULID())
        cdir = settings.studio_dir / "cases" / case["id"] / "chunks" / kind / uid
        cdir.mkdir(parents=True, exist_ok=True)
        with (cdir / f"part_{chunk_index:04d}").open("wb") as output:
            await asyncio.to_thread(shutil.copyfileobj, file.file, output)
        parts = sorted(cdir.glob("part_*"))
        if len(parts) < total_chunks:
            return {
                "complete": False,
                "upload_id": uid,
                "received_chunks": len(parts),
                "total_chunks": total_chunks,
            }
        # Copy one chunk at a time. A second full video in RAM can kill a small worker.
    ev_id = f"ev-{str(ULID()).lower()}"
    ev_dir = settings.studio_dir / "cases" / case["id"] / "evidence" / ev_id
    ev_dir.mkdir(parents=True, exist_ok=True)
    file_path = ev_dir / ("original" + ext)
    if total_chunks > 1:

        def join_parts():
            with file_path.open("wb") as output:
                for part in parts:
                    with part.open("rb") as source:
                        shutil.copyfileobj(source, output)

        await asyncio.to_thread(join_parts)
        shutil.rmtree(cdir, ignore_errors=True)
    else:
        with file_path.open("wb") as output:
            await asyncio.to_thread(shutil.copyfileobj, file.file, output)

    proof_map = {
        "anchor": "identity",
        "selfie": "identity",
        "presence": "presence",
        "screening": "ability",
    }
    proof = proof_map.get(step, "ability")
    ev_label = label or step.replace("_", " ").title()

    async def finalize():
        res = await process_case_media_evidence(
            conn=conn,
            settings=settings,
            registry=registry,
            case=case,
            ev_id=ev_id,
            step=step,
            kind=kind,
            label=ev_label,
            proof=proof,
            file_path=file_path,
            captured_by=case["candidate_email"],
            expected_phrase=phrase,
        )

        await studio_repo.write_audit(
            workspace_id=case["workspace_id"],
            case_id=case["id"],
            actor=case["candidate_email"],
            action="proof_room_step_completed",
            target=ev_id,
            detail={"step": step, "kind": kind, "verified": res["verified"]},
        )
        return {"complete": True, **res}

    if not background:
        return await finalize()

    # Let the HTTP request finish before decoding, inference and private storage.
    # Serialize these memory-intensive jobs on the small Render instance.
    gate = request.app.state.proof_upload_gate

    async def run():
        try:
            async with gate:
                await _require_open_room(conn, await _load_active_case_for_token(request, token))
                return await finalize()
        except AppError as exc:
            return AppError(exc.code, exc.message, exc.hint, exc.status_code)
        except Exception:
            logging.getLogger(__name__).exception("Proof Room processing failed for %s", ev_id)
            return AppError(
                "processing_failed", "The server could not finish saving this file. Please retry.",
                status_code=500,
            )
        finally:
            if getattr(conn, "files", None):
                await conn.rollback()
            asyncio.get_running_loop().call_later(600, jobs.pop, key, None)

    if key not in jobs:
        jobs[key] = asyncio.create_task(run(), name=f"proof-{ev_id}")
    return _upload_result(jobs[key])


@router.get("/p/{token}/journey")
async def get_passage_journey(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn

    ev_rows = await (
        await conn.execute(
            "SELECT id, kind, label, proof, step, quality_json, detectors_json, created_at "
            "FROM evidence WHERE case_id = ? ORDER BY created_at ASC",
            (case["id"],),
        )
    ).fetchall()
    db_rows = await (
        await conn.execute(
            "SELECT * FROM doubts WHERE case_id = ? ORDER BY created_at DESC", (case["id"],)
        )
    ).fetchall()
    friendly_doubts = [
        {
            "id": d["id"],
            "proof": d["proof"],
            "status": d["status"],
            "message": format_candidate_friendly_reason(dict(d)),
            "created_at": d["created_at"],
        }
        for d in db_rows
    ]
    evidence_out = []
    for r in ev_rows:
        q = json.loads(r["quality_json"] or "{}")
        dets = json.loads(r["detectors_json"] or "[]")
        flagged = any(d.get("flagged") for d in dets)
        needs_retry = not q.get("manual_review") and bool(
            flagged
            or (r["kind"] == "selfie" and q.get("face") == "unavailable")
            or (r["kind"] in ("presence_phrase", "presence") and q.get("phrase_recall") == 0.0)
        )
        evidence_out.append(
            {
                "id": r["id"],
                "kind": r["kind"],
                "label": r["label"],
                "proof": r["proof"],
                "step": r["step"],
                "flagged": flagged,
                "needs_retry": needs_retry,
                "created_at": r["created_at"],
            }
        )
    return {
        "case": {
            "id": case["id"],
            "ref": case["ref"],
            "candidate_name": case["candidate_name"],
            "role_title": case["role_title"],
            "stage": case["stage"],
            "proof_state": json.loads(case["proof_state_json"] or "{}"),
            "delete_after": case["delete_after"],
        },
        "recipe": json.loads(case["recipe_json"] or "{}"),
        "room": await _room_progress(conn, case),
        "evidence": evidence_out,
        "doubts": friendly_doubts,
    }


@router.get("/cases/{case_id}")
async def get_studio_case(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    crow = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.requirements_json
            FROM cases c
            JOIN roles r ON r.id = c.role_id
            WHERE c.id = ? AND c.workspace_id = ?
            """,
            (case_id, ctx.workspace.id),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="case_not_found",
            message="Case not found in this workspace.",
            hint="Return to Role Atlas or Today.",
            status_code=404,
        )

    ev_rows = await (
        await conn.execute(
            "SELECT * FROM evidence WHERE case_id = ? ORDER BY created_at ASC", (case_id,)
        )
    ).fetchall()
    db_rows = await (
        await conn.execute(
            "SELECT * FROM doubts WHERE case_id = ? ORDER BY created_at DESC", (case_id,)
        )
    ).fetchall()
    id_row = await (
        await conn.execute("SELECT * FROM id_documents WHERE case_id = ? LIMIT 1", (case_id,))
    ).fetchone()
    consent_row = await (
        await conn.execute("SELECT * FROM case_consents WHERE case_id = ?", (case_id,))
    ).fetchone()
    comp_rows = await (
        await conn.execute(
            """
            SELECT cc.id, cc.evidence_a_id, cc.evidence_b_id, cc.modality,
                   cc.similarity, cc.band, cc.quality_note, cc.created_at,
                   ea.label AS label_a, eb.label AS label_b
            FROM case_comparisons cc
            LEFT JOIN evidence ea ON ea.id = cc.evidence_a_id
            LEFT JOIN evidence eb ON eb.id = cc.evidence_b_id
            WHERE cc.case_id = ?
            ORDER BY cc.created_at DESC
            """,
            (case_id,),
        )
    ).fetchall()
    audit_events = await ctx.repo.list_audit(workspace_id=ctx.workspace.id, case_id=case_id)

    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="ledger_viewed",
        target=crow["ref"],
    )

    return {
        "case": {
            "id": crow["id"],
            "workspace_id": crow["workspace_id"],
            "role_id": crow["role_id"],
            "role_title": crow["role_title"],
            "ref": crow["ref"],
            "candidate_name": crow["candidate_name"],
            "candidate_email": crow["candidate_email"],
            "stage": crow["stage"],
            "proof_state": json.loads(crow["proof_state_json"] or "{}"),
            "consent_recorded": bool(consent_row and consent_row["withdrawn_at"] is None),
            "consent_at": consent_row["recorded_at"] if consent_row else None,
            "delete_after": crow["delete_after"],
            "slim_due_at": crow["slim_due_at"],
            "slimmed_at": crow["slimmed_at"],
            "created_at": crow["created_at"],
            "closed_at": crow["closed_at"],
        },
        "id_document": {
            "id": id_row["id"],
            "type": id_row["type"],
            "last4": id_row["last4"],
            "mask_method": id_row["mask_method"],
            "mask_verified": bool(id_row["mask_verified"]),
            "masked_image_url": f"/api/cases/{case_id}/media/id/masked_id.png",
        }
        if id_row
        else None,
        "evidence": [
            {
                "id": e["id"],
                "kind": e["kind"],
                "label": e["label"],
                "proof": e["proof"],
                "step": e["step"],
                "media_path": e["media_path"],
                "quality": json.loads(e["quality_json"] or "{}"),
                "detectors": json.loads(e["detectors_json"] or "[]"),
                "speaker_turns": json.loads(e["speaker_turns_json"] or "[]"),
                "captured_at": e["captured_at"],
                "captured_by": e["captured_by"],
            }
            for e in ev_rows
        ],
        "doubts": [
            {
                "id": d["id"],
                "type": d["type"],
                "proof": d["proof"],
                "status": d["status"],
                "raised_by": d["raised_by"],
                "reason": d["reason"],
                "allowed_challenges": json.loads(d["allowed_challenges_json"] or "[]"),
                "created_at": d["created_at"],
            }
            for d in db_rows
        ],
        "comparisons": [dict(c) for c in comp_rows],
        "audit_log": [a.model_dump() for a in audit_events],
    }


@router.get("/cases/{case_id}/media/{sub}/{filename}")
async def get_case_media(
    request: Request,
    case_id: str,
    sub: str,
    filename: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = request.app.state.studio_repo.conn
    crow = await (
        await conn.execute(
            "SELECT id FROM cases WHERE id = ? AND workspace_id = ?",
            (case_id, ctx.workspace.id),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="case_not_found",
            message="Case not found in this workspace.",
            hint="Return to Role Atlas or Today.",
            status_code=404,
        )
    settings = request.app.state.settings
    safe_name = Path(filename).name
    if sub == "id":
        target = settings.studio_dir / "cases" / case_id / "id" / safe_name
    else:
        target = settings.studio_dir / "cases" / case_id / "evidence" / Path(sub).name / safe_name
    if not await restore(conn, target):
        raise AppError(
            code="media_not_found",
            message="Case artifact not found.",
            hint="This file may have been erased per retention policy.",
            status_code=404,
        )
    return FileResponse(target)
