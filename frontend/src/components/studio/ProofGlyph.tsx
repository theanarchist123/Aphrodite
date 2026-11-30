import type { ProofKind, ProofState } from '@/lib/studio-types'

const STATE_LABELS: Record<ProofState, string> = {
  open: 'Open',
  proven: 'Proven',
  in_doubt: 'In doubt',
  resolved: 'Resolved (kintsugi seam)',
  unresolved: 'Unresolved',
  waived: 'Waived',
}

export function ProofGlyph({
  state,
  size = 18,
  title,
}: {
  state: ProofState
  size?: number
  title?: string
}) {
  const label = title ? `${title}: ${STATE_LABELS[state]}` : STATE_LABELS[state]

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center shrink-0 relative"
      style={{ width: size, height: size }}
    >
      {state === 'open' && (
        <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
          <circle
            cx="12"
            cy="12"
            r="8.5"
            fill="none"
            stroke="var(--ink-3)"
            strokeWidth="2"
          />
        </svg>
      )}

      {state === 'proven' && (
        <span
          className="block rounded-full"
          style={{
            width: size,
            height: size,
            background:
              'radial-gradient(circle at 34% 30%, #fff 0 10%, transparent 34%), conic-gradient(from 200deg, #FFC9DC, #CBB4FF, #A8DEFF, #BFF5DE, #FFE9C4, #FFC9DC)',
            boxShadow: 'inset -2px -2px 4px rgba(30,20,60,0.3)',
          }}
        />
      )}

      {state === 'in_doubt' && (
        <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="pg-doubt" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFE9C4" />
              <stop offset="100%" stopColor="#EFC358" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="9.5" fill="url(#pg-doubt)" opacity="0.88" />
          <path
            d="M8 5.5 L12.5 10.5 L10 14 L15.5 19"
            fill="none"
            stroke="#17132A"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {state === 'resolved' && (
        <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
          <defs>
            <linearGradient id="pg-nacre" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFC9DC" />
              <stop offset="50%" stopColor="#CBB4FF" />
              <stop offset="100%" stopColor="#A8DEFF" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="9.5" fill="url(#pg-nacre)" />
          <path
            d="M7.5 5.5 L12.5 10.5 L10 14 L16 19"
            fill="none"
            stroke="var(--seam, #D8B25A)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {state === 'unresolved' && (
        <span
          className="block rounded-full"
          style={{
            width: size,
            height: size,
            background: 'var(--ink-3)',
            opacity: 0.72,
          }}
        />
      )}

      {state === 'waived' && (
        <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
          <circle
            cx="12"
            cy="12"
            r="8.5"
            fill="none"
            stroke="var(--ink-3)"
            strokeWidth="2"
          />
          <line
            x1="6.5"
            y1="17.5"
            x2="17.5"
            y2="6.5"
            stroke="var(--ink-3)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  )
}

const PROOF_ORDER: Array<{ key: ProofKind; short: string; label: string }> = [
  { key: 'presence', short: 'P', label: 'Presence' },
  { key: 'identity', short: 'I', label: 'Identity' },
  { key: 'ability', short: 'A', label: 'Ability' },
  { key: 'handover', short: 'H', label: 'Handover' },
]

export function FourPearlRow({
  proofState,
  size = 16,
  showLabels = false,
}: {
  proofState: Record<ProofKind, ProofState>
  size?: number
  showLabels?: boolean
}) {
  return (
    <div className="inline-flex items-center gap-2.5 flex-wrap">
      {PROOF_ORDER.map((item) => (
        <div key={item.key} className="inline-flex items-center gap-1">
          <ProofGlyph state={proofState[item.key] ?? 'open'} size={size} title={item.label} />
          {showLabels && (
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-3)]">
              {item.label}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
