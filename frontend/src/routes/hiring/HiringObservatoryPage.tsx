import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchHiringStats } from '@/lib/hiring-api'
import { FunnelLoom } from '@/components/hiring/FunnelLoom'
import { Panel } from '@/components/ui/Panel'

export function HiringObservatoryPage() {
  const query = useQuery({
    queryKey: ['hiring-stats'],
    queryFn: fetchHiringStats,
  })

  const s = query.data

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Aphrodite · Hiring Telemetry</div>
          <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">
            Hiring Integrity Observatory
          </h1>
          <p className="text-sm text-[var(--ink-2)] mt-1 max-w-2xl">
            Pipeline stage funnel, signal quality distribution, and human resolution throughput
            across active dossiers.
          </p>
        </div>

        <Link to="/hiring" className="aph-btn">
          ← Dossier Wall
        </Link>
      </div>

      {query.isLoading || !s ? (
        <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
          Loading Hiring Observatory...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Panel>
              <div className="eyebrow">Total Dossiers</div>
              <div className="text-3xl font-serif text-[var(--ink)] mt-1">
                {s.total_candidates}
              </div>
              <div className="text-xs font-mono text-[var(--low)] mt-1">
                {s.consistent_count} consistent
              </div>
            </Panel>
            <Panel>
              <div className="eyebrow">Identity Breaks</div>
              <div className="text-3xl font-serif text-[var(--crit)] mt-1">
                {s.identity_break_count}
              </div>
              <div className="text-xs font-mono text-[var(--med)] mt-1">
                {s.needs_review_count} needs review
              </div>
            </Panel>
            <Panel>
              <div className="eyebrow">Linked Alerts</div>
              <div className="text-3xl font-serif text-[var(--accent)] mt-1">
                {s.alerts_open}
              </div>
              <div className="text-xs font-mono text-[var(--ink-3)] mt-1">
                {s.alerts_dismissed} dismissed · {s.alerts_confirmed} confirmed
              </div>
            </Panel>
            <Panel>
              <div className="eyebrow">Low-Quality Clips</div>
              <div className="text-3xl font-serif text-[var(--ink)] mt-1">
                {s.low_quality_stages}
              </div>
              <div className="text-xs font-mono text-[var(--ink-3)] mt-1">
                median resolve {s.median_resolve_hours}h
              </div>
            </Panel>
          </div>

          <Panel
            title="Pipeline Stage Funnel"
            note="Consistent vs review vs no-match by round type"
          >
            <FunnelLoom funnel={s.stage_funnel} />
          </Panel>
        </>
      )}
    </div>
  )
}
