import type { HiringStageRecord } from '@/lib/hiring-types'

const KIND_LABELS: Record<HiringStageRecord['kind'], string> = {
  photo: 'PHOTO',
  interview: 'INTERVIEW',
  reference: 'REFEREE',
  id_document: 'ID DOC',
  joining: 'JOINING',
}

export function PearlBead({
  stage,
  selected,
  onClick,
}: {
  stage: HiringStageRecord
  selected: boolean
  onClick: () => void
}) {
  const hasFlag = stage.detectors.some((d) => d.flagged)
  const lowQuality =
    stage.quality.face === 'low_quality' || stage.quality.voice === 'low_quality'

  const tone = hasFlag
    ? 'var(--crit)'
    : lowQuality
      ? 'var(--med)'
      : 'var(--low)'

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-center gap-2 px-3 py-2.5 rounded-xl border transition-all min-w-[120px] max-w-[155px] text-center"
      style={{
        background: selected ? 'var(--panel-2)' : 'var(--panel)',
        borderColor: selected ? 'var(--accent)' : 'var(--line)',
        boxShadow: selected ? '0 0 0 1px var(--accent)' : 'none',
      }}
    >
      <div className="flex items-center gap-2">
        <span
          className="w-4 h-4 rounded-full border-2 inline-block shrink-0"
          style={{
            borderColor: tone,
            background: selected ? tone : `color-mix(in srgb, ${tone} 26%, transparent)`,
          }}
        />
        <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-3)]">
          {KIND_LABELS[stage.kind]}
        </span>
      </div>
      <div className="text-[13px] font-medium text-[var(--ink)] leading-tight line-clamp-2">
        {stage.label}
      </div>
      <div className="flex flex-wrap justify-center gap-1 text-[10px] font-mono">
        {stage.quality.face && (
          <span
            className="px-1.5 py-0.5 rounded bg-black/20"
            style={{
              color:
                stage.quality.face === 'low_quality' ? 'var(--med)' : 'var(--ink-2)',
            }}
          >
            F:{stage.quality.face === 'good' ? 'ok' : stage.quality.face === 'low_quality' ? 'low' : 'n/a'}
          </span>
        )}
        {stage.quality.voice && (
          <span
            className="px-1.5 py-0.5 rounded bg-black/20"
            style={{
              color:
                stage.quality.voice === 'low_quality' ? 'var(--med)' : 'var(--ink-2)',
            }}
          >
            V:{stage.quality.voice === 'good' ? 'ok' : stage.quality.voice === 'low_quality' ? 'low' : 'n/a'}
          </span>
        )}
        {hasFlag && (
          <span className="px-1.5 py-0.5 rounded text-[var(--crit)] bg-black/20">
            FLAG
          </span>
        )}
      </div>
    </button>
  )
}
