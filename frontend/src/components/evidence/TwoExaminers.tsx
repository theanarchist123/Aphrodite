import { Panel } from '@/components/ui/Panel'
import type { DetectorScore } from '@/lib/types'

/** Models never earn "100%" or "0%" in this UI. */
function formatLikelihood(score: number) {
  if (score >= 0.995) return '>99%'
  if (score < 0.005) return '<1%'
  return `${Math.round(score * 100)}%`
}

export function TwoExaminers({ detectors }: { detectors: DetectorScore[] }) {
  const flagged = detectors.filter((d) => d.flagged).length

  return (
    <Panel
      title={detectors.length > 1 ? 'Two examiners' : 'Visual examiner'}
      note={`${flagged} of ${detectors.length} flagged this media`}
    >
      <div style={{ display: 'grid', gap: 4 }}>
        {detectors.map((d) => {
          const tone = d.flagged ? 'var(--crit)' : 'var(--ink-3)'
          return (
            <div
              key={d.id}
              data-evidence-id={d.id}
              style={{ padding: '14px 0', borderTop: '1px solid var(--line)', borderRadius: 4 }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <b style={{ display: 'block' }}>{d.name}</b>
                  <span style={{ fontSize: 13, color: 'var(--ink-2)' }}>
                    Looks for: {d.looks_for}
                  </span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ font: '400 30px/1.1 var(--serif)', display: 'block' }}>
                    {formatLikelihood(d.raw_score)}
                  </span>
                  <span className="note" style={{ color: tone }}>
                    {d.flagged ? '● Flagged' : '○ Did not flag'}
                  </span>
                </div>
              </div>

              <div
                role="img"
                aria-label={`Score ${formatLikelihood(d.raw_score)}, flag line ${Math.round(d.threshold * 100)}%`}
                style={{ position: 'relative', height: 18, marginTop: 10 }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: '7px 0',
                    borderRadius: 4,
                    background: 'var(--line)',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 7,
                    bottom: 7,
                    left: 0,
                    width: `${d.raw_score * 100}%`,
                    borderRadius: 4,
                    background: tone,
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${d.threshold * 100}%`,
                    width: 2,
                    background: 'var(--ink)',
                  }}
                />
              </div>
              <div className="note">Flag line at {Math.round(d.threshold * 100)}%</div>
            </div>
          )
        })}
      </div>
      <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '12px 0 0' }}>
        Each examiner has its own blind spots, so one flag is enough to raise the risk. No flag does
        not prove the media is authentic.
      </p>
    </Panel>
  )
}
