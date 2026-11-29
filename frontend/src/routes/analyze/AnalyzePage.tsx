import { useEffect, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { useNavigate } from 'react-router-dom'
import { ContourPortrait } from '@/components/brand/ContourPortrait'
import { PipelineStrip } from '@/components/evidence/PipelineStrip'
import {
  ApiClientError,
  analyzeUrl,
  previewUrl,
  uploadMediaForScan,
} from '@/lib/api'
import type { StageEvent, UrlPreviewResponse } from '@/lib/types'
import { useScanEvents } from '@/lib/useScanEvents'

const HERO_FINDINGS = [
  { label: 'iris asymmetry', x: -0.3, y: -0.07 },
  { label: 'blend seam, jaw', x: 0.4, y: 0.74 },
  { label: 'lip texture', x: -0.08, y: 0.53, flip: true },
]

export function AnalyzePage() {
  const navigate = useNavigate()
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const [scanId, setScanId] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [urlFetching, setUrlFetching] = useState(false)
  const [urlPreview, setUrlPreview] = useState<UrlPreviewResponse | null>(null)
  const [errorInfo, setErrorInfo] = useState<{ message: string; hint: string } | null>(null)
  const [sampleStep, setSampleStep] = useState<{
    stage: StageEvent['stage'] | null
    label: string
    log: string
  } | null>(null)

  const { event } = useScanEvents(scanId)

  useEffect(() => {
    if (!scanId || !event) return
    if (event.status === 'complete') {
      const timer = window.setTimeout(() => {
        navigate(`/scan/${scanId}`)
      }, 350)
      return () => window.clearTimeout(timer)
    }
    if (event.status === 'failed') {
      setErrorInfo({
        message: event.message,
        hint: 'Check that the uploaded media is valid and try again.',
      })
    }
  }, [scanId, event, navigate])

  const handleFile = async (file: File) => {
    setErrorInfo(null)
    setSampleStep(null)
    setUrlPreview(null)
    setSelectedName(file.name)
    setUploading(true)
    try {
      const created = await uploadMediaForScan(file)
      setScanId(created.scan_id)
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorInfo({ message: err.message, hint: err.hint })
      } else {
        setErrorInfo({
          message: 'Could not reach the Aphrodite backend API.',
          hint: 'Run the sample case or start the FastAPI server on port 8000.',
        })
      }
    } finally {
      setUploading(false)
    }
  }

  const handleFetchPreview = async () => {
    const clean = urlInput.trim()
    if (!clean) return
    setErrorInfo(null)
    setUrlPreview(null)
    setUrlFetching(true)
    try {
      const prev = await previewUrl(clean)
      setUrlPreview(prev)
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorInfo({ message: err.message, hint: err.hint })
      } else {
        setErrorInfo({
          message: 'Could not inspect remote URL.',
          hint: 'Verify the URL is reachable and the backend API is running.',
        })
      }
    } finally {
      setUrlFetching(false)
    }
  }

  const handleScanUrl = async () => {
    if (!urlPreview) return
    setErrorInfo(null)
    setSampleStep(null)
    setSelectedName(urlPreview.filename)
    setUploading(true)
    try {
      const created = await analyzeUrl(urlPreview.url)
      setUrlPreview(null)
      setScanId(created.scan_id)
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorInfo({ message: err.message, hint: err.hint })
      } else {
        setErrorInfo({
          message: 'Remote media download failed.',
          hint: 'Confirm the link points directly to a media file.',
        })
      }
    } finally {
      setUploading(false)
    }
  }

  const runSampleScan = () => {
    setErrorInfo(null)
    setScanId(null)
    setUrlPreview(null)
    setSelectedName('urgent_wire_request.mp4 (sample)')
    const steps: Array<{ stage: StageEvent['stage']; log: string }> = [
      { stage: 'separate', log: 'frames: 24 extracted · audio: 24.0 s separated' },
      { stage: 'detect', log: 'face model: 19/24 frames likely synthetic · voice model: likely cloned' },
      { stage: 'examine', log: 'heatmap ready · 2 metadata anomalies · 4 scam phrases' },
      { stage: 'fuse', log: 'fused risk 91/100 → CRITICAL' },
      { stage: 'report', log: 'report written. Opening case APH-0417…' },
    ]
    let i = 0
    const next = () => {
      if (i < steps.length) {
        const s = steps[i]!
        setSampleStep({ stage: s.stage, label: 'Examining sample file', log: s.log })
        i++
        window.setTimeout(next, 420)
      } else {
        setSampleStep({
          stage: 'complete',
          label: 'Complete',
          log: 'Opening sample case APH-0417…',
        })
        window.setTimeout(() => navigate('/scan/sample'), 250)
      }
    }
    next()
  }

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    noClick: true,
    multiple: false,
    onDropAccepted: (files) => {
      if (files[0]) void handleFile(files[0])
    },
  })

  const currentStage = sampleStep?.stage ?? event?.stage ?? (scanId ? 'separate' : null)
  const statusLabel =
    sampleStep?.label ??
    (uploading
      ? 'Uploading…'
      : event
        ? `${event.progress}% · ${event.status}`
        : scanId
          ? 'Queued'
          : 'Idle')
  const logMessage =
    sampleStep?.log ??
    event?.message ??
    (uploading ? `Submitting ${selectedName}…` : '')

  return (
    <div className="aph-rise">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
          gap: 48,
          alignItems: 'center',
          paddingTop: 20,
        }}
      >
        <div>
          <div className="eyebrow">Multimodal deepfake intelligence</div>
          <h1
            style={{
              font: '400 clamp(52px, 7.6vw, 108px)/0.94 var(--serif)',
              letterSpacing: '-0.025em',
              margin: '20px 0 24px',
            }}
          >
            Look beneath
            <br />
            the{' '}
            <em
              style={{
                fontStyle: 'italic',
                background: 'var(--nacre-text)',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                paddingRight: '0.06em',
              }}
            >
              surface.
            </em>
          </h1>
          <p style={{ fontSize: 18, color: 'var(--ink-2)', maxWidth: '50ch' }}>
            Upload a face, a voice or a video. Aphrodite shows what was altered,
            where the evidence sits and what to do next.
          </p>

          <div
            {...getRootProps()}
            style={{
              marginTop: 34,
              borderRadius: 22,
              padding: 1,
              background: isDragActive
                ? 'var(--nacre)'
                : 'linear-gradient(120deg, var(--line-2), var(--line) 40%, var(--line-2))',
            }}
          >
            <input {...getInputProps()} aria-label="Upload media file" />
            <div style={{ borderRadius: 21, background: 'var(--panel)', padding: 22 }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <strong style={{ display: 'block', fontSize: 16 }}>
                    {selectedName ? `${selectedName}` : 'Drop media to examine'}
                  </strong>
                  <span className="note">Image, audio or video</span>
                </div>
                <button type="button" className="aph-btn" onClick={open} disabled={uploading}>
                  Choose file
                </button>
                <button
                  type="button"
                  className="aph-btn primary"
                  onClick={runSampleScan}
                  disabled={uploading}
                >
                  Run sample scan →
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  marginTop: 18,
                  borderTop: '1px solid var(--line)',
                  paddingTop: 18,
                  flexWrap: 'wrap',
                }}
              >
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleFetchPreview()
                  }}
                  placeholder="https://  paste a direct media link"
                  aria-label="Media link"
                  style={{
                    flex: 1,
                    minWidth: 180,
                    background: 'var(--bg-2)',
                    border: '1px solid var(--line)',
                    borderRadius: 999,
                    padding: '10px 18px',
                    font: '13px var(--mono)',
                  }}
                />
                <button
                  type="button"
                  className="aph-btn"
                  disabled={urlFetching || uploading || !urlInput.trim()}
                  onClick={() => void handleFetchPreview()}
                >
                  {urlFetching ? 'Checking…' : 'Fetch'}
                </button>
              </div>
            </div>
          </div>

          {urlPreview && (
            <div
              className="aph-panel"
              style={{
                marginTop: 14,
                padding: 16,
                display: 'flex',
                gap: 14,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              {urlPreview.thumbnail && (
                <img
                  src={urlPreview.thumbnail}
                  alt={urlPreview.filename}
                  style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 10 }}
                />
              )}
              <div style={{ flex: 1, minWidth: 160 }}>
                <strong style={{ display: 'block', fontSize: 14 }}>{urlPreview.filename}</strong>
                <span className="note">
                  {urlPreview.domain} · {urlPreview.media_type} ({urlPreview.content_type})
                  {urlPreview.size_bytes != null
                    ? ` · ${(urlPreview.size_bytes / 1024).toFixed(1)} KB`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                className="aph-btn primary"
                disabled={uploading}
                onClick={() => void handleScanUrl()}
              >
                Scan link →
              </button>
              <button
                type="button"
                className="aph-btn"
                onClick={() => setUrlPreview(null)}
              >
                Cancel
              </button>
            </div>
          )}

          {errorInfo && (
            <div
              role="alert"
              style={{
                marginTop: 14,
                padding: '12px 16px',
                borderRadius: 12,
                border: '1px solid color-mix(in srgb, var(--crit) 45%, transparent)',
                background: 'color-mix(in srgb, var(--crit) 10%, transparent)',
              }}
            >
              <strong style={{ display: 'block', fontSize: 14 }}>{errorInfo.message}</strong>
              {errorInfo.hint && <span className="note">{errorInfo.hint}</span>}
            </div>
          )}

          <div className="note" style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 14 }}>
            <span>JPG · PNG · WEBP</span>
            <span>WAV · MP3 · M4A · OGG</span>
            <span>MP4 · MOV · WEBM</span>
          </div>
        </div>

        <ContourPortrait
          mode="lens"
          findings={HERO_FINDINGS}
          className="w-full max-w-[500px] justify-self-center"
        />
      </div>

      <PipelineStrip
        currentStage={currentStage}
        statusLabel={statusLabel}
        logMessage={logMessage}
      />
    </div>
  )
}
