import type { SignalContribution } from '@/lib/types'

const COLORS: Record<string, string> = {
  face: 'var(--crit)',
  voice: 'var(--high)',
  scam: 'var(--med)',
  metadata: 'var(--accent)',
  rule_uplift: 'color-mix(in srgb, var(--crit) 60%, var(--accent))',
}

export function ContributionBar({
  contributions,
  rules,
}: {
  contributions: SignalContribution[]
  rules: string[]
}) {
  if (!contributions.length) return null
  const total = Math.max(
    1,
    contributions.reduce((acc, c) => acc + c.points, 0),
  )

  return (
    <div style={{ marginTop: 14 }}>
      <div
        role="img"
        aria-label="Signal contribution breakdown"
        style={{
          display: 'flex',
          gap: 2,
          height: 10,
          borderRadius: 6,
          overflow: 'hidden',
          background: 'var(--bg-2)',
        }}
      >
        {contributions.map((c) => (
          <div
            key={c.signal}
            style={{
              width: `${Math.max(3, (c.points / total) * 100)}%`,
              background: COLORS[c.signal] ?? 'var(--ink-3)',
            }}
            title={`${c.signal}: +${c.points} pts`}
          />
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 8 }}>
        {contributions.map((c) => (
          <span key={c.signal} className="note" style={{ fontSize: 11 }}>
            {c.signal.replace('_', ' ')}: {c.points}
          </span>
        ))}
      </div>

      {rules.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {rules.map((r) => (
            <span
              key={r}
              style={{
                font: '10.5px var(--mono)',
                padding: '3px 8px',
                borderRadius: 999,
                border: '1px solid var(--line-2)',
                color: 'var(--ink-2)',
              }}
            >
              {r}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
