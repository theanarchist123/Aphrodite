import { useState } from 'react'
import { ContourPortrait } from '@/components/brand/ContourPortrait'
import { SimilarityGauge } from '@/components/hiring/SimilarityGauge'
import { SwipeCompare } from '@/components/hiring/SwipeCompare'
import { Panel } from '@/components/ui/Panel'
import type { CompareResult, CompareSideSummary } from '@/lib/hiring-types'

function SideColumn({
  side,
  isSample,
}: {
  side: CompareSideSummary
  isSample: boolean
}) {
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
        <strong>{side.label}</strong>
        <span className="note">{side.filename}</span>
      </div>

      {isSample || !side.best_frames.length ? (
        <div style={{ maxWidth: 260 }}>
          <ContourPortrait
            mode="surface"
            interactive={false}
            arched={false}
            captionLeft={side.label}
            captionRight={isSample ? 'Illustrative specimen' : side.media_type}
          />
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
          }}
        >
          {side.best_frames.slice(0, 6).map((url, idx) => (
            <img
              key={url}
              src={url}
              alt={`${side.label} frame ${idx + 1}`}
              style={{
                width: '100%',
                aspectRatio: '1',
                objectFit: 'cover',
                borderRadius: 10,
                border: '1px solid var(--line)',
              }}
            />
          ))}
        </div>
      )}

      {side.audio_url && !isSample && (
        <audio controls src={side.audio_url} style={{ width: '100%' }} />
      )}

      <div style={{ display: 'grid', gap: 4 }}>
        {side.face_quality && (
          <div className="note">
            Face quality: {side.face_quality.status} ({side.face_quality.frames_used} frame(s), sharpness{' '}
            {side.face_quality.mean_sharpness})
            {side.face_quality.reason ? ` · ${side.face_quality.reason}` : ''}
          </div>
        )}
        {side.voice_quality && (
          <div className="note">
            Voice quality: {side.voice_quality.status} ({side.voice_quality.candidate_speech_s}s candidate speech)
            {side.voice_quality.reason ? ` · ${side.voice_quality.reason}` : ''}
          </div>
        )}
      </div>
    </div>
  )
}

export function Mirror({
  result,
  isSample = false,
}: {
  result: CompareResult
  isSample?: boolean
}) {
  const [swipeMode, setSwipeMode] = useState(false)
  const frameA = result.side_a.best_frames[0]
  const frameB = result.side_b.best_frames[0]
  const canSwipe = Boolean(!isSample && frameA && frameB)

  return (
    <Panel
      title="The Mirror — stage comparison"
      right={
        canSwipe ? (
          <button
            type="button"
            className="aph-btn"
            style={{ padding: '6px 14px', fontSize: 12 }}
            onClick={() => setSwipeMode((s) => !s)}
          >
            {swipeMode ? 'Side by side' : 'Swipe overlay'}
          </button>
        ) : undefined
      }
    >
      <p style={{ color: 'var(--ink-2)', marginTop: 0, marginBottom: 18 }}>{result.summary}</p>

      {swipeMode && canSwipe ? (
        <SwipeCompare
          srcA={frameA!}
          srcB={frameB!}
          labelA={result.side_a.label}
          labelB={result.side_b.label}
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 22,
          }}
        >
          <SideColumn side={result.side_a} isSample={isSample} />
          <SideColumn side={result.side_b} isSample={isSample} />
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 14,
          marginTop: 22,
        }}
      >
        <SimilarityGauge
          label="Face"
          result={result.face}
          matchThreshold={0.75}
          mismatchThreshold={0.55}
        />
        <SimilarityGauge
          label="Voice"
          result={result.voice}
          matchThreshold={0.7}
          mismatchThreshold={0.45}
        />
      </div>

      <p className="note" style={{ marginTop: 14, marginBottom: 0 }}>
        {result.disclaimer}
      </p>
    </Panel>
  )
}
