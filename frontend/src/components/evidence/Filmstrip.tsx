import { LineArea } from '@/components/charts/LineArea'
import { Panel } from '@/components/ui/Panel'
import { mediaUrl } from '@/lib/api'
import type { FrameScore } from '@/lib/types'

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function Filmstrip({
  scanId,
  frames,
  selectedFrame,
  onSelectFrame,
  isSample = false,
}: {
  scanId: string
  frames: FrameScore[]
  selectedFrame: number | null
  onSelectFrame: (frameIndex: number, timestampS: number) => void
  isSample?: boolean
}) {
  if (!frames.length) return null

  const scored = frames.filter((f): f is FrameScore & { score: number } => f.score != null)
  const chartPoints = scored.map((f) => ({
    xLabel: fmtSec(f.t),
    value: Math.round(f.score * 100),
    tooltip: `${fmtSec(f.t)} · frame #${f.index} · score ${Math.round(f.score * 100)}%`,
  }))

  return (
    <Panel
      id="p-frames"
      title="Key-frame timeline & filmstrip"
      note={!scored.length ? 'Preview only. Visual scoring was unavailable.' : "Per key frame · dashed line marks 50 · click frame to inspect heatmap"}
    >
      <div
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 12,
          marginBottom: 16,
        }}
      >
        {frames.map((f) => {
          const isSelected = selectedFrame === f.index
          const tint =
            f.score == null ? 'var(--line)' : f.score >= 0.8
              ? 'var(--crit)'
              : f.score >= 0.55
                ? 'var(--high)'
                : f.score >= 0.3
                  ? 'var(--med)'
                  : 'var(--low)'
          return (
            <button
              key={f.index}
              type="button"
              data-evidence-id={`frame-${f.index}`}
              onClick={() => onSelectFrame(f.index, f.t)}
              style={{
                flex: 'none',
                width: 72,
                padding: 3,
                borderRadius: 10,
                background: isSelected ? 'var(--panel-2)' : 'var(--bg-2)',
                border: isSelected ? `2px solid ${tint}` : '1px solid var(--line)',
                textAlign: 'left',
              }}
            >
              {isSample ? (
                <div
                  style={{
                    height: 44,
                    borderRadius: 6,
                    background: `linear-gradient(135deg, var(--panel-2), color-mix(in srgb, ${tint} 28%, transparent))`,
                    display: 'grid',
                    placeItems: 'center',
                    font: '500 10px var(--mono)',
                    color: 'var(--ink-2)',
                  }}
                >
                  #{f.index}
                </div>
              ) : (
                <img
                  src={mediaUrl(scanId, `frame/${f.index}/thumb`)}
                  alt={`Frame ${f.index}`}
                  style={{
                    width: '100%',
                    height: 44,
                    objectFit: 'cover',
                    borderRadius: 6,
                    display: 'block',
                  }}
                />
              )}
              <div
                style={{
                  height: 3,
                  borderRadius: 2,
                  background: tint,
                  marginTop: 4,
                }}
              />
              <div className="note" style={{ fontSize: 10, marginTop: 2 }}>
                {fmtSec(f.t)} · {f.score == null ? 'n/a' : Math.round(f.score * 100)}
              </div>
            </button>
          )
        })}
      </div>

      {scored.length > 0 && <LineArea
        points={chartPoints}
        maxValue={100}
        ticks={[0, 50, 100]}
        threshold={50}
        color="var(--crit)"
        ariaLabel="Face synthetic score across key frames"
        onSelectIndex={(idx) => {
          const fr = scored[idx]
          if (fr) onSelectFrame(fr.index, fr.t)
        }}
      />}
    </Panel>
  )
}
