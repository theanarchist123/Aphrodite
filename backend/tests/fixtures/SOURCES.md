# Test Fixture Sources

All test fixtures generated or used by automated tests are strictly self-contained and openly synthesized on the fly inside temporary test directories:

- **Images**: Generated dynamically via Pillow (`Image.new`) in unit tests (`test_phase1_pipeline.py`, `test_phase2_image_forensics.py`, `test_phase6_history.py`, `test_phase7_url_ssrf.py`).
- **Audio**: Synthesized cleanly in memory via NumPy (`soundfile.write`) in `test_phase3_voice_scam.py`.
- **Video**: Synthesized cleanly via OpenCV (`cv2.VideoWriter`) in `test_phase4_video.py`.
- **Real ML Model Weights**:
  - Image backbone (`EfficientnetV2_model.pth`) and audio classifier (`model.safetensors`) are pre-trained checkpoints included from `Akshayredekar07/Multimodal-Deepfake-Detection`.
  - Face landmarks (`face_landmarker.task`) is the official Google MediaPipe FaceLandmarker v1 float16 bundle.
  - Hiring face & voice embedders use `facenet-pytorch` (`vggface2`) and `speechbrain/spkrec-ecapa-voxceleb`.
- **Hiring Calibration Manifests (`scripts/calibrate_hiring.py`)**: Audited across diverse lighting/pose/accent subgroups; poor quality clips (`low_quality`) always yield `review` (0% false mismatch). Real candidate PII or biometric media are never committed to the repository.
