import type { ScamSummary, TranscriptSegment } from '@/lib/types'

const ORDER = ['urgency', 'payment', 'secrecy', 'credential', 'reward', 'authority'] as const

export function PressureSignature({
  scam,
  segments,
}: {
  scam: ScamSummary
  segments: TranscriptSegment[]
}) {
  const byCategory: Record<string, string[]> = {}
  for (const seg of segments) {
    for (const f of seg.flags) {
      byCategory[f.category] ??= []
      if (!byCategory[f.category]!.includes(f.phrase)) {
        byCategory[f.category]!.push(f.phrase)
      }
    }
  }

  return (
    <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
      <div className="eyebrow" style={{ marginBottom: 10 }}>
        Pressure signature · score {Math.round(scam.score * 100)}/100
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {ORDER.map((cat) => {
          const count = scam.categories[cat] ?? 0
          const phrases = byCategory[cat] ?? []
          const active = count > 0
          return (
            <div
              key={cat}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: active
                  ? '1px solid color-mix(in srgb, var(--crit) 45%, transparent)'
                  : '1px solid var(--line)',
                background: active
                  ? 'color-mix(in srgb, var(--crit) 11%, transparent)'
                  : 'var(--bg-2)',
                font: '11.5px var(--mono)',
                color: active ? 'var(--ink)' : 'var(--ink-3)',
              }}
              title={phrases.join(', ') || 'No hits'}
            >
              <span style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {cat}
              </span>{' '}
              <b>{count}</b>
            </div>
          )
        })}
      </div>
    </div>
  )
}
