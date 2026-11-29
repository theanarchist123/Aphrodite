import { Link } from 'react-router-dom'
import type { CandidateCase, CandidateStatus } from '@/lib/hiring-types'

const STATUS_META: Record<
  CandidateStatus,
  { color: string; label: string }
> = {
  CONSISTENT: { color: 'var(--low)', label: 'Consistent' },
  NEEDS_REVIEW: { color: 'var(--med)', label: 'Needs Review' },
  IDENTITY_BREAK: { color: 'var(--crit)', label: 'Identity Break' },
  LINKED: { color: 'var(--accent)', label: 'Linked' },
}

export function DossierCard({ candidate }: { candidate: CandidateCase }) {
  const primary = candidate.status[0] ?? 'CONSISTENT'
  const meta = STATUS_META[primary]

  return (
    <Link
      to={`/hiring/c/${encodeURIComponent(candidate.id)}`}
      className="group block rounded-2xl border border-[var(--line)] bg-[var(--panel)] hover:border-[var(--line-2)] transition overflow-hidden"
    >
      <div className="h-1.5 w-full" style={{ background: meta.color }} />
      <div className="p-5 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] text-[var(--ink-3)]">
              {candidate.ref} · {candidate.pipeline_stage}
            </div>
            <h3 className="text-xl font-serif text-[var(--ink)] mt-0.5 group-hover:text-[var(--accent)] transition-colors">
              {candidate.display_name}
            </h3>
            <div className="text-xs text-[var(--ink-2)]">{candidate.role}</div>
          </div>
          <div className="flex flex-wrap justify-end gap-1">
            {candidate.status.map((st) => {
              const sm = STATUS_META[st]
              return (
                <span
                  key={st}
                  className="px-2 py-0.5 rounded-full font-mono text-[10px] uppercase tracking-[0.08em] border"
                  style={{
                    color: sm.color,
                    borderColor: `color-mix(in srgb, ${sm.color} 45%, transparent)`,
                    background: `color-mix(in srgb, ${sm.color} 12%, transparent)`,
                  }}
                >
                  {sm.label}
                </span>
              )
            })}
          </div>
        </div>

        <p className="text-xs text-[var(--ink-2)] line-clamp-2 min-h-[2rem]">
          {candidate.verdict_headline}
        </p>

        {/* Mini stage pearl strip */}
        <div className="flex items-center gap-1.5 pt-1">
          {candidate.stages.length === 0 ? (
            <span className="font-mono text-[11px] text-[var(--ink-3)]">No stages yet</span>
          ) : (
            candidate.stages.map((st, idx) => (
              <div key={st.id} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  title={st.label}
                  style={{
                    background: st.detectors.some((d) => d.flagged)
                      ? 'var(--crit)'
                      : st.quality.face === 'low_quality' || st.quality.voice === 'low_quality'
                        ? 'var(--med)'
                        : 'var(--low)',
                  }}
                />
                {idx < candidate.stages.length - 1 && (
                  <span className="w-4 h-px bg-[var(--line-2)] inline-block" />
                )}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] text-[11px] font-mono text-[var(--ink-3)]">
          <span>
            {candidate.consent.recorded && !candidate.consent.withdrawn_at
              ? 'Consent OK'
              : 'Consent pending'}
          </span>
          <div className="flex items-center gap-2">
            {candidate.stages.some(
              (s) => s.quality.face === 'low_quality' || s.quality.voice === 'low_quality',
            ) && (
              <span className="text-[var(--med)]" title="Contains low-quality signal">
                low-quality clip
              </span>
            )}
            <span>
              {candidate.stages.length} stage{candidate.stages.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>
    </Link>
  )
}
