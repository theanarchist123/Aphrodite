import type { ComparisonBand, ModalityMatchResult } from '@/lib/hiring-types'

const BAND_LABEL: Record<ComparisonBand, string> = {
  match: 'Match',
  review: 'Needs review',
  mismatch: 'No match',
  unavailable: 'Unavailable',
}

const BAND_CLASS: Record<ComparisonBand, string> = {
  match: 'LOW',
  review: 'MEDIUM',
  mismatch: 'CRITICAL',
  unavailable: 'LOW',
}

export function SimilarityGauge({
  label,
  result,
  matchThreshold,
  mismatchThreshold,
}: {
  label: string
  result?: ModalityMatchResult | null
  matchThreshold: number
  mismatchThreshold: number
}) {
  if (!result) return null
  const pct = result.similarity != null ? Math.round(Math.max(0, result.similarity) * 100) : null
  const mismatchPct = Math.round(mismatchThreshold * 100)
  const matchPct = Math.round(matchThreshold * 100)

  return (
    <div
      style={{
        padding: 16,
        borderRadius: 14,
        border: '1px solid var(--line)',
        background: 'var(--bg-2)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <span className="eyebrow">{label} similarity</span>
        <span className={`tier-badge ${BAND_CLASS[result.band]}`}>{BAND_LABEL[result.band]}</span>
      </div>

      <div style={{ font: '400 38px/1.15 var(--serif)', margin: '8px 0' }}>
        {pct != null ? `${pct}%` : '—'}
      </div>

      <div
        style={{
          position: 'relative',
          height: 10,
          borderRadius: 999,
          overflow: 'hidden',
          display: 'flex',
          background: 'var(--panel)',
        }}
      >
        <div style={{ width: `${mismatchPct}%`, background: 'color-mix(in srgb, var(--crit) 45%, transparent)' }} />
        <div
          style={{
            width: `${Math.max(0, matchPct - mismatchPct)}%`,
            background: 'color-mix(in srgb, var(--med) 45%, transparent)',
          }}
        />
        <div style={{ flex: 1, background: 'color-mix(in srgb, var(--low) 45%, transparent)' }} />
        {pct != null && (
          <span
            aria-label={`${label} similarity pointer at ${pct}%`}
            style={{
              position: 'absolute',
              left: `calc(${pct}% - 2px)`,
              top: -2,
              width: 4,
              height: 14,
              borderRadius: 2,
              background: 'var(--ink)',
            }}
          />
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', font: '10.5px var(--mono)', color: 'var(--ink-3)', marginTop: 6 }}>
        <span>no match &lt;{mismatchPct}%</span>
        <span>review</span>
        <span>match ≥{matchPct}%</span>
      </div>

      {result.quality_note && (
        <p className="note" style={{ marginTop: 8, marginBottom: 0, color: 'var(--med)' }}>
          {result.quality_note}
        </p>
      )}
    </div>
  )
}
