import type { ProofKind, RecipeBlock, RecipeStep } from '@/lib/studio-types'

const STRENGTH_SCORE: Record<RecipeBlock['strength'], number> = {
  none: 0,
  light: 1,
  standard: 2,
  strict: 3,
}

export function RecipeGlyph({ steps, size = 44 }: { steps: RecipeStep[]; size?: number }) {
  const maxByProof: Record<ProofKind, number> = {
    presence: 0,
    identity: 0,
    ability: 0,
    handover: 0,
  }
  for (const st of steps) {
    for (const blk of st.blocks) {
      const score = STRENGTH_SCORE[blk.strength] ?? 1
      if (score > maxByProof[blk.proof]) maxByProof[blk.proof] = score
    }
  }

  const r = size / 2 - 4
  const c = size / 2
  const quads = [
    { key: 'presence' as const, d: `M ${c} ${c} L ${c} ${c - r} A ${r} ${r} 0 0 1 ${c + r} ${c} Z` },
    { key: 'identity' as const, d: `M ${c} ${c} L ${c + r} ${c} A ${r} ${r} 0 0 1 ${c} ${c + r} Z` },
    { key: 'ability' as const, d: `M ${c} ${c} L ${c} ${c + r} A ${r} ${r} 0 0 1 ${c - r} ${c} Z` },
    { key: 'handover' as const, d: `M ${c} ${c} L ${c - r} ${c} A ${r} ${r} 0 0 1 ${c} ${c - r} Z` },
  ]

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      role="img"
      aria-label="Proof recipe strength glyph"
    >
      {quads.map((q) => {
        const lvl = maxByProof[q.key]
        const op = lvl === 0 ? 0.08 : lvl === 1 ? 0.35 : lvl === 2 ? 0.65 : 0.95
        const fill =
          lvl === 0
            ? 'var(--ink-3)'
            : q.key === 'identity'
              ? 'var(--accent)'
              : q.key === 'presence'
                ? 'var(--low)'
                : q.key === 'ability'
                  ? '#A8DEFF'
                  : 'var(--seam, #D8B25A)'
        return (
          <path
            key={q.key}
            d={q.d}
            fill={fill}
            fillOpacity={op}
            stroke="var(--panel)"
            strokeWidth="1.5"
          />
        )
      })}
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--line-2)" strokeWidth="1.2" />
    </svg>
  )
}
