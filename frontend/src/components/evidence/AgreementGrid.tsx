import { Panel } from '@/components/ui/Panel'
import type { AgreementType } from '@/lib/types'

const CELLS: Array<{ key: AgreementType; title: string; subtitle: string; tierClass: string }> = [
  { key: 'both_real', title: 'Both authentic', subtitle: 'Face < 50% · Voice < 50%', tierClass: 'LOW' },
  { key: 'face_only', title: 'Face swapped', subtitle: 'Face ≥ 50% · Voice < 50%', tierClass: 'HIGH' },
  { key: 'voice_only', title: 'Voice cloned', subtitle: 'Face < 50% · Voice ≥ 50%', tierClass: 'HIGH' },
  { key: 'both_fake', title: 'Both synthetic', subtitle: 'Face ≥ 50% · Voice ≥ 50%', tierClass: 'CRITICAL' },
]

export function AgreementGrid({
  agreement,
  faceScore,
  voiceScore,
}: {
  agreement: AgreementType | null
  faceScore: number | null
  voiceScore: number | null
}) {
  if (!agreement) return null

  return (
    <Panel
      title="Cross-modal agreement"
      note={`Face ${faceScore != null ? `${Math.round(faceScore * 100)}%` : 'n/a'} vs Voice ${voiceScore != null ? `${Math.round(voiceScore * 100)}%` : 'n/a'}`}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 10,
        }}
      >
        {CELLS.map((cell) => {
          const active = cell.key === agreement
          return (
            <div
              key={cell.key}
              className={cell.tierClass}
              style={{
                padding: '14px 16px',
                borderRadius: 12,
                border: active ? '1.5px solid var(--c)' : '1px solid var(--line)',
                background: active
                  ? 'color-mix(in srgb, var(--c) 12%, transparent)'
                  : 'var(--bg-2)',
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14, color: active ? 'var(--ink)' : 'var(--ink-2)' }}>
                {cell.title}
              </div>
              <div className="note" style={{ marginTop: 4 }}>
                {cell.subtitle}
              </div>
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
