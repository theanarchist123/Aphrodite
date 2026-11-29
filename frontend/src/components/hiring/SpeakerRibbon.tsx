import type { SpeakerTurnSegment } from '@/lib/hiring-types'

export function SpeakerRibbon({
  turns,
  candidateSpeechS,
  onSwapCluster,
  busy = false,
}: {
  turns: SpeakerTurnSegment[]
  candidateSpeechS?: number | null
  onSwapCluster?: (cluster: 0 | 1) => void
  busy?: boolean
}) {
  const maxEnd = turns.reduce((acc, t) => Math.max(acc, t.end), 0)
  const totalS = maxEnd > 0 ? maxEnd : 1

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-3.5 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--ink-3)]">
          Speaker Turn Ribbon ·{' '}
          {candidateSpeechS !== null && candidateSpeechS !== undefined
            ? `${candidateSpeechS.toFixed(1)}s candidate speech`
            : 'No voice timeline'}
        </div>
        {onSwapCluster && turns.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onSwapCluster(0)}
              className="px-2 py-1 rounded-md border border-[var(--line)] hover:border-[var(--accent)] text-[11px] font-mono text-[var(--ink-2)]"
            >
              Use Speaker A
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSwapCluster(1)}
              className="px-2 py-1 rounded-md border border-[var(--line)] hover:border-[var(--accent)] text-[11px] font-mono text-[var(--ink-2)]"
            >
              Use Speaker B
            </button>
          </div>
        )}
      </div>

      {turns.length === 0 ? (
        <div className="h-5 rounded bg-black/20 flex items-center px-2 font-mono text-[10px] text-[var(--ink-3)]">
          No speaker turn separation segments recorded.
        </div>
      ) : (
        <div className="relative h-6 rounded-md overflow-hidden border border-[var(--line)] bg-black/25">
          {turns.map((turn, idx) => {
            const leftPct = (turn.start / totalS) * 100
            const widthPct = Math.max(((turn.end - turn.start) / totalS) * 100, 1.5)
            const isCand = turn.speaker === 'candidate'
            return (
              <div
                key={`${turn.start}-${turn.end}-${idx}`}
                title={`${turn.speaker} (${turn.start.toFixed(1)}s–${turn.end.toFixed(1)}s)`}
                className="absolute top-0 bottom-0"
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  background: isCand
                    ? 'var(--accent)'
                    : 'repeating-linear-gradient(45deg, rgba(239,195,88,0.38), rgba(239,195,88,0.38) 4px, rgba(239,195,88,0.12) 4px, rgba(239,195,88,0.12) 8px)',
                  opacity: isCand ? 0.85 : 0.75,
                }}
              />
            )
          })}
        </div>
      )}

      <div className="flex items-center gap-4 font-mono text-[10px] text-[var(--ink-3)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[var(--accent)] inline-block" /> Candidate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[var(--med)] inline-block opacity-75" />{' '}
          Interviewer / Other
        </span>
      </div>
    </div>
  )
}
