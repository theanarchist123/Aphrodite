import { Link } from 'react-router-dom'
import type { ComparisonBand, StageLinkComparison } from '@/lib/hiring-types'

function worstBand(link: StageLinkComparison): ComparisonBand {
  const bands = [link.face?.band, link.voice?.band].filter(Boolean) as ComparisonBand[]
  if (bands.includes('mismatch')) return 'mismatch'
  if (bands.includes('review')) return 'review'
  if (bands.includes('match')) return 'match'
  return 'unavailable'
}

const BAND_META: Record<ComparisonBand, { color: string; label: string; dash: string }> = {
  match: { color: 'var(--low)', label: 'Match', dash: 'solid' },
  review: { color: 'var(--med)', label: 'Needs review', dash: 'dashed' },
  mismatch: { color: 'var(--crit)', label: 'No match', dash: 'solid' },
  unavailable: { color: 'var(--ink-3)', label: 'Unavailable', dash: 'dotted' },
}

export function ThreadSegment({
  candidateId,
  link,
}: {
  candidateId: string
  link: StageLinkComparison
}) {
  const band = worstBand(link)
  const meta = BAND_META[band]

  const parts: string[] = []
  if (link.face?.similarity !== undefined && link.face.similarity !== null) {
    parts.push(`F ${Math.round(link.face.similarity * 100)}%`)
  }
  if (link.voice?.similarity !== undefined && link.voice.similarity !== null) {
    parts.push(`V ${Math.round(link.voice.similarity * 100)}%`)
  }

  return (
    <Link
      to={`/hiring/c/${encodeURIComponent(candidateId)}/compare/${encodeURIComponent(link.a)}/${encodeURIComponent(link.b)}`}
      className="group flex flex-col items-center justify-center px-2 py-1.5 rounded-lg hover:bg-white/5 transition min-w-[104px]"
      title="Open side-by-side Mirror for these two stages"
    >
      <div
        className="w-full h-0 mb-1.5"
        style={{
          borderTop: `2.5px ${meta.dash} ${meta.color}`,
        }}
      />
      <span
        className="font-mono text-[10px] uppercase tracking-[0.12em]"
        style={{ color: meta.color }}
      >
        {meta.label}
      </span>
      <span className="font-mono text-[10px] text-[var(--ink-3)] mt-0.5">
        {parts.length ? parts.join(' · ') : 'inspect'}
      </span>
    </Link>
  )
}
