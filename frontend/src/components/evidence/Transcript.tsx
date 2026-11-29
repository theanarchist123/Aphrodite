import type { TranscriptSegment } from '@/lib/types'

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function renderHighlighted(seg: TranscriptSegment) {
  if (!seg.flags.length) return seg.text
  const sorted = [...seg.flags].sort((a, b) => a.start - b.start)
  const parts: Array<{ text: string; category?: string }> = []
  let cursor = 0
  for (const fl of sorted) {
    if (fl.start > cursor) {
      parts.push({ text: seg.text.slice(cursor, fl.start) })
    }
    parts.push({ text: seg.text.slice(fl.start, fl.end), category: fl.category })
    cursor = fl.end
  }
  if (cursor < seg.text.length) {
    parts.push({ text: seg.text.slice(cursor) })
  }

  return parts.map((p, idx) =>
    p.category ? (
      <span
        key={idx}
        style={{
          background: 'color-mix(in srgb, var(--crit) 17%, transparent)',
          borderBottom: '1.5px solid var(--crit)',
          padding: '1px 3px',
          borderRadius: 3,
        }}
      >
        {p.text}
        <sup
          style={{
            font: '9.5px var(--mono)',
            color: 'var(--crit)',
            marginLeft: 4,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}
        >
          {p.category}
        </sup>
      </span>
    ) : (
      <span key={idx}>{p.text}</span>
    ),
  )
}

export function Transcript({
  segments,
  currentTime,
  onSeek,
  status,
  reason,
}: {
  segments: TranscriptSegment[]
  currentTime: number
  onSeek: (t: number) => void
  status: 'ok' | 'unavailable'
  reason?: string | null
}) {
  if (status === 'unavailable' || !segments.length) {
    return (
      <p className="note" style={{ margin: 0 }}>
        {reason ?? 'No spoken transcript available for this file.'}
      </p>
    )
  }

  return (
    <ul
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        borderTop: '1px solid var(--line)',
      }}
    >
      {segments.map((seg) => {
        const isCurrent = currentTime > 0 && currentTime >= seg.start && currentTime < seg.end
        return (
          <li
            key={seg.id}
            data-evidence-id={seg.id}
            onClick={() => onSeek(seg.start + 0.05)}
            style={{
              display: 'grid',
              gridTemplateColumns: '52px 1fr',
              gap: 12,
              padding: '11px 8px',
              borderBottom: '1px solid var(--line)',
              cursor: 'pointer',
              borderRadius: 4,
              background: isCurrent ? 'var(--panel-2)' : 'transparent',
            }}
          >
            <time style={{ font: '12px/2 var(--mono)', color: 'var(--ink-3)' }}>
              {formatTime(seg.start)}
            </time>
            <span>{renderHighlighted(seg)}</span>
          </li>
        )
      })}
    </ul>
  )
}
