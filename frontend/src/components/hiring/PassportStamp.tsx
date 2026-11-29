import type { HiringStageRecord } from '@/lib/hiring-types'

export function PassportStamp({ stage }: { stage: HiringStageRecord }) {
  const masked = stage.id_last4 ? `•••• ${stage.id_last4}` : '•••• ----'
  const flagged = stage.detectors.some((d) => d.flagged)
  const tone = flagged
    ? 'var(--crit)'
    : stage.quality.face === 'low_quality'
      ? 'var(--med)'
      : 'var(--low)'

  return (
    <div
      className="relative rounded-xl border p-4 bg-[var(--panel-2)] flex items-center justify-between gap-4"
      style={{
        borderColor: `color-mix(in srgb, ${tone} 35%, var(--line))`,
      }}
    >
      <div>
        <div className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--ink-3)]">
          Government ID Verification
        </div>
        <div className="text-base font-serif text-[var(--ink)] mt-0.5">{stage.label}</div>
        <div className="font-mono text-sm text-[var(--ink-2)] mt-1">
          Document ending in <strong className="text-[var(--ink)]">{masked}</strong>
        </div>
        <div className="font-mono text-[10px] text-[var(--ink-3)] mt-1">
          Full ID numbers are never stored in Aphrodite.
        </div>
      </div>

      <div
        className="shrink-0 px-3 py-1.5 rounded-lg border-2 font-mono text-[11px] uppercase tracking-[0.12em] -rotate-3"
        style={{
          color: tone,
          borderColor: tone,
          background: `color-mix(in srgb, ${tone} 10%, transparent)`,
        }}
      >
        {flagged ? 'Needs Review' : 'Face Extracted'}
      </div>
    </div>
  )
}
