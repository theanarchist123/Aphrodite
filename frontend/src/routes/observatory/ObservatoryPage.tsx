import { useQuery } from '@tanstack/react-query'
import { LineArea } from '@/components/charts/LineArea'
import { Panel } from '@/components/ui/Panel'
import { TierBadge, type RiskTier } from '@/components/ui/TierBadge'
import { fetchStats } from '@/lib/api'
import { SAMPLE_STATS } from '@/mocks/fixtures'

const TIER_ORDER: RiskTier[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

export function ObservatoryPage() {
  const { data, isError } = useQuery({
    queryKey: ['stats', 14],
    queryFn: () => fetchStats(14),
  })

  const stats = isError || !data ? SAMPLE_STATS : data
  const totalScans = stats.total_scans
  const maxDaily = Math.max(4, ...stats.daily_counts.map((d) => d.count))

  const dayPoints = stats.daily_counts.map((d) => ({
    xLabel: d.date.slice(5),
    value: d.count,
    tooltip: `${d.date} · ${d.count} scan(s)`,
  }))

  return (
    <div className="aph-rise">
      <div style={{ padding: '24px 0 28px' }}>
        <div className="eyebrow">
          Analytics · last {stats.days} days {isError ? '· sample fallback' : ''}
        </div>
        <h1
          style={{
            font: '400 clamp(42px, 5.6vw, 72px)/1 var(--serif)',
            letterSpacing: '-0.02em',
            marginTop: 10,
          }}
        >
          The observatory.
        </h1>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 16,
        }}
      >
        <Panel>
          <div className="eyebrow">Media examined</div>
          <div style={{ font: '400 60px/1.1 var(--serif)', marginTop: 8 }}>
            {totalScans.toLocaleString()}
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '8px 0 0' }}>
            {stats.previous_period_delta >= 0 ? `+${stats.previous_period_delta}` : stats.previous_period_delta} vs previous period
          </p>
        </Panel>

        <Panel>
          <div className="eyebrow">Flagged high/critical</div>
          <div style={{ font: '400 52px/1.1 var(--serif)', marginTop: 8 }}>
            {Math.round(stats.flagged_rate * 100)}%
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '8px 0 0' }}>
            {stats.flagged_count} flagged scans
          </p>
        </Panel>

        <Panel>
          <div className="eyebrow">Critical cases</div>
          <div style={{ font: '400 52px/1.1 var(--serif)', marginTop: 8 }}>
            {stats.critical_count}
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '8px 0 0' }}>
            Multi-modal or scam risk
          </p>
        </Panel>

        <Panel>
          <div className="eyebrow">Median scan time</div>
          <div style={{ font: '400 52px/1.1 var(--serif)', marginTop: 8 }}>
            {(stats.median_scan_ms / 1000).toFixed(1)}s
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '8px 0 0' }}>
            All media types
          </p>
        </Panel>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 16,
          marginTop: 16,
        }}
      >
        <Panel title="Scans per day" note={`Last ${stats.days} days`}>
          <LineArea
            points={dayPoints}
            maxValue={maxDaily}
            ticks={[0, Math.round(maxDaily / 2), maxDaily]}
            color="var(--accent)"
            ariaLabel="Daily scan count"
          />
        </Panel>

        <Panel title="Risk distribution" note={`${totalScans} scans`}>
          <div
            role="img"
            aria-label="Tier distribution"
            style={{ display: 'flex', gap: 2, height: 30, marginBottom: 18 }}
          >
            {TIER_ORDER.map((t) => {
              const count = stats.tier_distribution[t] ?? 0
              return (
                <div
                  key={t}
                  className={t}
                  style={{
                    flex: Math.max(0.2, count),
                    background: 'var(--c)',
                    borderRadius: 3,
                    opacity: count ? 1 : 0.2,
                  }}
                />
              )
            })}
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {TIER_ORDER.map((t) => {
              const count = stats.tier_distribution[t] ?? 0
              const pct = totalScans ? Math.round((count / totalScans) * 100) : 0
              return (
                <li
                  key={t}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 0',
                    borderTop: '1px solid var(--line)',
                    font: '13px var(--mono)',
                  }}
                >
                  <TierBadge tier={t} />
                  <span>
                    {count} · {pct}%
                  </span>
                </li>
              )
            })}
          </ul>
        </Panel>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
          gap: 16,
          marginTop: 16,
        }}
      >
        <Panel title="Flagged rate by media type">
          {stats.media_breakdown.map((m) => (
            <div key={m.media_type} style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                <span style={{ textTransform: 'capitalize' }}>{m.media_type}</span>
                <span className="note">
                  {Math.round(m.rate * 100)}% of {m.total}
                </span>
              </div>
              <div style={{ height: 8, background: 'var(--line)', borderRadius: 4, overflow: 'hidden' }}>
                <span
                  style={{
                    display: 'block',
                    height: '100%',
                    width: `${Math.round(m.rate * 100)}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
            </div>
          ))}
        </Panel>

        <Panel title="Top scam signals" note="matches">
          {stats.top_scam_phrases.length ? (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {stats.top_scam_phrases.map((item) => (
                <li
                  key={`${item.phrase}-${item.category}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 0',
                    borderTop: '1px solid var(--line)',
                    font: '13px var(--mono)',
                  }}
                >
                  <span>“{item.phrase}”</span>
                  <span>{item.hits}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">No scam phrases recorded yet.</p>
          )}
        </Panel>
      </div>
    </div>
  )
}
