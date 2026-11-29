import type { HiringStageRecord } from '@/lib/hiring-types'

export function RefereeCard({
  stage,
  onToggleVerify,
  busy = false,
}: {
  stage: HiringStageRecord
  onToggleVerify?: (verified: boolean) => void
  busy?: boolean
}) {
  const flagged = stage.detectors.some((d) => d.flagged)
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--ink-3)]">
            Reference Integrity Card
          </div>
          <div className="text-base font-serif text-[var(--ink)] mt-0.5">
            {stage.referee_name || stage.label}
          </div>
          <div className="text-xs text-[var(--ink-2)]">
            {stage.referee_company || 'External Referee'}
          </div>
        </div>

        <span
          className="px-2.5 py-1 rounded-full font-mono text-[10px] uppercase tracking-[0.1em] border"
          style={{
            color: stage.referee_verified ? 'var(--low)' : 'var(--med)',
            borderColor: stage.referee_verified ? 'var(--low)' : 'var(--med)',
            background: stage.referee_verified
              ? 'color-mix(in srgb, var(--low) 12%, transparent)'
              : 'color-mix(in srgb, var(--med) 12%, transparent)',
          }}
        >
          {stage.referee_verified ? 'Official Number Verified' : 'Unverified Number'}
        </span>
      </div>

      <div className="font-mono text-[11px] text-[var(--ink-2)]">
        {flagged
          ? 'Audio synthetic-voice check raised a review flag.'
          : 'Audio authentic; referee voice not matched against candidate biometric track.'}
      </div>

      {onToggleVerify && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleVerify(!stage.referee_verified)}
          className="aph-btn self-start text-xs"
        >
          {stage.referee_verified
            ? 'Clear Official-Number Mark'
            : 'Mark Verified via Company Switchboard'}
        </button>
      )}
    </div>
  )
}
