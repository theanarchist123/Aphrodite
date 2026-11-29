import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ContributionBar } from '@/components/charts/ContributionBar'
import { AgreementGrid } from '@/components/evidence/AgreementGrid'
import { Filmstrip } from '@/components/evidence/Filmstrip'
import { Fingerprint } from '@/components/evidence/Fingerprint'
import { HeatmapViewer } from '@/components/evidence/HeatmapViewer'
import { PipelineStrip } from '@/components/evidence/PipelineStrip'
import { Playbook } from '@/components/evidence/Playbook'
import { PressureSignature } from '@/components/evidence/PressureSignature'
import { ProvenanceTrail } from '@/components/evidence/ProvenanceTrail'
import { SignalStrip } from '@/components/evidence/SignalStrip'
import { Transcript } from '@/components/evidence/Transcript'
import { TwoExaminers } from '@/components/evidence/TwoExaminers'
import { VerdictText } from '@/components/evidence/VerdictText'
import { Waveform } from '@/components/evidence/Waveform'
import { Panel } from '@/components/ui/Panel'
import { TierBadge } from '@/components/ui/TierBadge'
import { fetchScan, mediaUrl } from '@/lib/api'
import type { ScanReport } from '@/lib/types'
import { useScanEvents } from '@/lib/useScanEvents'
import { SAMPLE_VIDEO_REPORT } from '@/mocks/fixtures'

function isCompleteReport(data: unknown): data is ScanReport {
  return Boolean(
    data &&
      typeof data === 'object' &&
      (data as ScanReport).status === 'complete' &&
      'media' in (data as ScanReport),
  )
}

export function ReportPage() {
  const { id } = useParams<{ id: string }>()
  const isSample = id === 'sample' || id === SAMPLE_VIDEO_REPORT.scan_id
  const [currentTime, setCurrentTime] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [selectedFrame, setSelectedFrame] = useState<number | null>(null)

  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['scan', id],
    queryFn: () => (isSample ? Promise.resolve(SAMPLE_VIDEO_REPORT) : fetchScan(id!)),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const val = query.state.data
      if (!val || (val.status !== 'complete' && val.status !== 'failed')) return 1200
      return false
    },
  })

  const durationS = isCompleteReport(data) ? data.media.duration_s ?? 24 : 24
  useEffect(() => {
    if (!isPlaying) return
    const timer = window.setInterval(() => {
      setCurrentTime((t) => {
        if (t + 0.25 >= durationS) {
          setIsPlaying(false)
          return durationS
        }
        return t + 0.25
      })
    }, 250)
    return () => window.clearInterval(timer)
  }, [isPlaying, durationS])

  const activeScanId =
    data && data.status !== 'complete' && data.status !== 'failed' ? id ?? null : null
  const { event } = useScanEvents(activeScanId)

  if (isLoading) {
    return (
      <div className="aph-rise">
        <Panel title="Loading examination">
          <p style={{ color: 'var(--ink-2)' }}>Retrieving case record…</p>
        </Panel>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="aph-rise">
        <Panel title="Case unavailable">
          <p style={{ color: 'var(--ink-2)', marginBottom: 16 }}>
            We could not load this case. It may have been deleted or expired.
          </p>
          <Link className="aph-btn" to="/">
            ← Back to Analyze
          </Link>
        </Panel>
      </div>
    )
  }

  if (data.status === 'failed') {
    return (
      <div className="aph-rise">
        <Panel title={`Case ${data.case_number} failed`}>
          <p style={{ color: 'var(--crit)', marginBottom: 16 }}>
            {data.error ?? 'Unexpected processing failure.'}
          </p>
          <Link className="aph-btn" to="/">
            ← Try another file
          </Link>
        </Panel>
      </div>
    )
  }

  if (!isCompleteReport(data)) {
    const stage = event?.stage ?? data.stage ?? 'separate'
    if (event?.status === 'complete') void refetch()
    return (
      <div className="aph-rise">
        <div style={{ paddingTop: 20 }}>
          <div className="eyebrow">Case {data.case_number}</div>
          <h1 style={{ font: 'italic 400 clamp(42px, 6vw, 72px)/1 var(--serif)', marginTop: 10 }}>
            Examining media…
          </h1>
        </div>
        <PipelineStrip
          currentStage={stage}
          statusLabel={event ? `${event.progress}% · ${event.status}` : data.status}
          logMessage={event?.message ?? 'Running examination pipeline…'}
        />
      </div>
    )
  }

  const tier = data.fusion?.tier ?? 'LOW'
  const score = data.fusion?.score ?? 0
  const hasVisual = data.media.type === 'image' || data.media.type === 'video'

  const activeFrame = selectedFrame ?? data.face?.peak_frame ?? null

  const heatmapSrc = data.face?.heatmap_note
    ? undefined
    : data.media.type === 'image'
      ? mediaUrl(data.scan_id, 'heatmap')
      : activeFrame != null
        ? mediaUrl(data.scan_id, `frame/${activeFrame}/heatmap`)
        : undefined

  const imageSrc =
    data.media.type === 'image'
      ? mediaUrl(data.scan_id, 'original')
      : activeFrame != null
        ? mediaUrl(data.scan_id, `frame/${activeFrame}`)
        : undefined

  return (
    <div className="aph-rise">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          gap: 30,
          alignItems: 'end',
          padding: '22px 0 28px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div>
          <div className="eyebrow">
            Case {data.case_number} {isSample ? '· sample data' : ''}
          </div>
          <h1
            style={{
              font: 'italic 400 clamp(48px, 7vw, 96px)/0.98 var(--serif)',
              letterSpacing: '-0.02em',
              margin: '10px 0 14px',
            }}
          >
            {data.verdict?.headline ?? 'Complete'}.
          </h1>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px 22px',
              font: '12.5px var(--mono)',
              color: 'var(--ink-2)',
            }}
          >
            <span>{data.media.filename}</span>
            <span>{data.media.type}</span>
            {data.media.width && data.media.height && (
              <span>
                {data.media.width}×{data.media.height}
              </span>
            )}
            <span>{new Date(data.created_at).toLocaleString()}</span>
          </div>
        </div>

        <div style={{ width: 'min(390px, 100%)' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 16,
              marginBottom: 12,
            }}
          >
            <span style={{ font: '400 64px/1 var(--serif)', fontVariantNumeric: 'lining-nums' }}>
              {score}
              <small style={{ font: '13px var(--mono)', color: 'var(--ink-3)', marginLeft: 4 }}>
                /100 risk
              </small>
            </span>
            <TierBadge tier={tier} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 3 }}>
            {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const).map((t) => (
              <div
                key={t}
                className={t}
                style={{
                  height: 8,
                  borderRadius: 2,
                  background:
                    t === tier ? 'var(--c)' : 'color-mix(in srgb, var(--c) 26%, transparent)',
                  boxShadow:
                    t === tier
                      ? '0 0 16px color-mix(in srgb, var(--c) 65%, transparent)'
                      : undefined,
                }}
              />
            ))}
          </div>
          {data.fusion && (
            <ContributionBar
              contributions={data.fusion.contributions}
              rules={data.fusion.rules}
            />
          )}
        </div>
      </div>

      <SignalStrip report={data} />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: hasVisual
            ? 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))'
            : '1fr',
          gap: 22,
          marginTop: 26,
          alignItems: 'start',
        }}
      >
        {hasVisual && (
          <div style={{ maxWidth: 520 }}>
            <HeatmapViewer
              imageSrc={imageSrc}
              heatmapSrc={heatmapSrc}
              regions={data.face?.regions ?? []}
              isSample={isSample}
              faceFound={data.face?.status !== 'no_face'}
              unavailableNote={data.face?.heatmap_note}
              aspectRatio={
                data.media.width && data.media.height
                  ? `${data.media.width} / ${data.media.height}`
                  : undefined
              }
              captionLeft={
                activeFrame != null
                  ? `Frame #${activeFrame}`
                  : data.media.filename
              }
            />
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 22, minWidth: 0 }}>
          {data.verdict && <VerdictText verdict={data.verdict} />}

          {data.face?.detectors?.length ? (
            <TwoExaminers detectors={data.face.detectors} />
          ) : null}

          {data.media.type === 'video' && data.face?.frames.length ? (
            <Filmstrip
              scanId={data.scan_id}
              frames={data.face.frames}
              selectedFrame={activeFrame}
              onSelectFrame={(idx, t) => {
                setSelectedFrame(idx)
                setCurrentTime(t)
              }}
              isSample={isSample}
            />
          ) : null}

          {data.media.type === 'video' && data.fusion?.agreement && (
            <AgreementGrid
              agreement={data.fusion.agreement}
              faceScore={data.face?.score ?? null}
              voiceScore={data.voice?.score ?? null}
            />
          )}

          {(data.voice || data.transcript) && (
            <Panel
              id="p-audio"
              title="Voice and transcript"
              right={
                data.voice?.score != null ? (
                  <TierBadge
                    tier={data.voice.score >= 0.5 ? 'HIGH' : 'LOW'}
                    label={data.voice.score >= 0.5 ? 'LIKELY CLONED' : 'LIKELY NATURAL'}
                  />
                ) : undefined
              }
            >
              <Waveform
                audioSrc={isSample ? undefined : mediaUrl(data.scan_id, 'audio')}
                windows={data.voice?.windows ?? []}
                durationS={data.media.duration_s ?? 24}
                currentTime={currentTime}
                onSeek={setCurrentTime}
                isPlaying={isPlaying}
                onTogglePlay={() => {
                  if (currentTime >= (data.media.duration_s ?? 24)) setCurrentTime(0)
                  setIsPlaying((p) => !p)
                }}
              />
              {data.transcript && (
                <Transcript
                  segments={data.transcript.segments}
                  currentTime={currentTime}
                  onSeek={setCurrentTime}
                  status={data.transcript.status}
                  reason={data.transcript.reason}
                />
              )}
              {data.scam && (
                <PressureSignature
                  scam={data.scam}
                  segments={data.transcript?.segments ?? []}
                />
              )}
            </Panel>
          )}

          {data.metadata && <ProvenanceTrail metadata={data.metadata} />}

          <Playbook
            scanId={data.scan_id}
            actions={data.actions}
            isSample={isSample}
          />

          <Fingerprint media={data.media} createdAt={data.created_at} />
        </div>
      </div>
    </div>
  )
}
