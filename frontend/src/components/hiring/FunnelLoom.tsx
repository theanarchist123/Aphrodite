import type { HiringStatsResponse } from '@/lib/hiring-types'

export function FunnelLoom({ funnel }: { funnel: HiringStatsResponse['stage_funnel'] }) {
  if (!funnel.length) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--line-2)] p-8 text-center text-sm text-[var(--ink-3)]">
        No hiring stage records captured yet.
      </div>
    )
  }

  const maxTotal = Math.max(...funnel.map((f) => f.total), 1)

  return (
    <div className="flex flex-col gap-3">
      {funnel.map((row) => {
        const totalW = Math.max((row.total / maxTotal) * 100, 8)
        const breakW = row.total ? (row.breaks / row.total) * totalW : 0
        const revW = row.total ? (row.reviews / row.total) * totalW : 0
        const okW = Math.max(totalW - breakW - revW, 0)

        return (
          <div key={row.kind} className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="uppercase tracking-[0.1em] text-[var(--ink)]">{row.kind}</span>
              <span className="text-[var(--ink-2)]">
                {row.total} processed · {row.reviews} review · {row.breaks} no-match
              </span>
            </div>
            <div className="h-4 rounded-full bg-black/25 overflow-hidden flex border border-[var(--line)]">
              {okW > 0 && (
                <div
                  style={{ width: `${okW}%`, background: 'var(--low)' }}
                  title="Consistent"
                />
              )}
              {revW > 0 && (
                <div
                  style={{ width: `${revW}%`, background: 'var(--med)' }}
                  title="Needs review"
                />
              )}
              {breakW > 0 && (
                <div
                  style={{ width: `${breakW}%`, background: 'var(--crit)' }}
                  title="No match"
                />
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
