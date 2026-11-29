import type { ScanStage, StageEvent } from '@/lib/types'

const STAGES: Array<{ key: ScanStage; step: string; title: string; detail: string }> = [
  {
    key: 'separate',
    step: 'Step 1',
    title: 'Separate',
    detail: 'Video is split into key frames and an audio track.',
  },
  {
    key: 'detect',
    step: 'Step 2',
    title: 'Detect',
    detail: 'Face and voice models score each signal on its own.',
  },
  {
    key: 'examine',
    step: 'Step 3',
    title: 'Examine',
    detail: 'Heatmaps, file metadata and transcript are collected.',
  },
  {
    key: 'fuse',
    step: 'Step 4',
    title: 'Fuse',
    detail: 'The signals are weighed together into a risk tier.',
  },
  {
    key: 'report',
    step: 'Step 5',
    title: 'Report',
    detail: 'A language model writes the findings and next actions.',
  },
]

export function PipelineStrip({
  currentStage,
  statusLabel = 'Idle',
  logMessage = '',
}: {
  currentStage: StageEvent['stage'] | null
  statusLabel?: string
  logMessage?: string
}) {
  const activeIdx =
    currentStage === 'complete'
      ? STAGES.length
      : currentStage
        ? STAGES.findIndex((s) => s.key === currentStage)
        : -1

  return (
    <div style={{ marginTop: 70, borderTop: '1px solid var(--line)' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: 12,
          flexWrap: 'wrap',
          paddingBlock: 22,
        }}
      >
        <h2 style={{ font: '400 clamp(28px, 3.4vw, 40px)/1.1 var(--serif)' }}>
          One upload, five examinations
        </h2>
        <span className="note">{statusLabel}</span>
      </div>

      <ol
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 1,
          background: 'var(--line)',
          border: '1px solid var(--line)',
          borderRadius: 18,
          overflow: 'hidden',
          listStyle: 'none',
          margin: 0,
          padding: 0,
        }}
      >
        {STAGES.map((st, idx) => {
          const isDone = activeIdx > idx || currentStage === 'complete'
          const isActive = activeIdx === idx && currentStage !== 'complete'
          return (
            <li
              key={st.key}
              style={{
                background: isActive ? 'var(--panel-2)' : 'var(--panel)',
                padding: 20,
                position: 'relative',
              }}
            >
              <i
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  height: 2,
                  width: isDone ? '100%' : isActive ? '60%' : '0%',
                  background: 'var(--nacre)',
                  transition: 'width 0.5s ease',
                }}
              />
              <span className="eyebrow">{st.step}</span>
              <b style={{ display: 'block', margin: '10px 0 6px', fontSize: 16 }}>
                {st.title}
              </b>
              <p style={{ fontSize: 13.5, color: 'var(--ink-2)', margin: 0 }}>{st.detail}</p>
            </li>
          )
        })}
      </ol>

      <div
        role="status"
        style={{
          marginTop: 14,
          font: '12.5px/1.9 var(--mono)',
          color: 'var(--ink-2)',
          minHeight: 24,
        }}
      >
        {logMessage ? `› ${logMessage}` : ''}
      </div>
    </div>
  )
}
