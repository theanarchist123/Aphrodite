import math

import numpy as np
import soundfile as sf

from app.detectors.audio_detection import slice_sliding_windows, top_third_mean
from app.forensics.scam_detector import detect_scam_patterns
from app.schemas import TranscriptSegment


def test_sliding_windows_skip_silent_segments(tmp_path):
    sr = 16000
    t = np.linspace(0, 10.0, int(10.0 * sr), endpoint=False, dtype=np.float32)
    wave = np.zeros_like(t)
    # Voiced tones in 0..4s and 6..10s, silence in 4..6s -> wait chunk 4..8 has sound from 6..8,
    # let's make 0..4s loud and 4..10s pure silence so trailing windows are silent and skipped!
    wave[: 4 * sr] = 0.25 * np.sin(2 * math.pi * 440.0 * t[: 4 * sr])
    slices = slice_sliding_windows(wave, sample_rate=sr, window_s=4.0, hop_s=2.0, min_rms=0.01)
    # 0..4 (loud), 2..6 (half loud -> rms ~ 0.125 >= 0.01), 4..8 (silent), 6..10 (silent)
    assert len(slices) == 2
    assert slices[0][0] == 0.0 and slices[0][1] == 4.0
    assert slices[1][0] == 2.0 and slices[1][1] == 6.0


def test_top_third_mean():
    assert round(top_third_mean([0.1, 0.2, 0.3, 0.9, 0.8, 0.1]), 4) == 0.85


def test_scam_detector_patterns_offsets_and_false_positive_guard():
    segs = [
        TranscriptSegment(
            id="seg-0",
            start=0.0,
            end=4.0,
            text="Please prepare the send the funds report for tomorrow.",
        ),
        TranscriptSegment(
            id="seg-1",
            start=4.0,
            end=9.0,
            text="Wait, send the funds right away and keep this between us, text me the OTP.",
        ),
    ]
    out_segs, summary = detect_scam_patterns(segs)

    # First segment has "send the funds report" which must NOT flag payment
    assert out_segs[0].flags == []

    # Second segment has payment + urgency + secrecy + credential
    cats = {f.category for f in out_segs[1].flags}
    assert cats == {"payment", "urgency", "secrecy", "credential"}
    for f in out_segs[1].flags:
        assert out_segs[1].text[f.start : f.end] == f.phrase

    # Expected: 1 - (1-0.40)*(1-0.30)*(1-0.35)*(1-0.45) = 1 - 0.15015 = 0.84985
    assert abs(summary.score - 0.8498) < 0.001
    assert summary.categories["payment"] == 1
    assert summary.categories["credential"] == 1


def test_audio_wav_write_roundtrip(tmp_path):
    p = tmp_path / "tone.wav"
    sr = 16000
    tone = 0.2 * np.sin(2 * math.pi * 220 * np.linspace(0, 1, sr, dtype=np.float32))
    sf.write(str(p), tone, sr)
    assert p.exists()
