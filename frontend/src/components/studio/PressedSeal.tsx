import type { SealCheckResult } from '@/lib/studio-types'

export function PressedSeal({ seal }: { seal: SealCheckResult }) {
  const mono = (seal.workspace_name || 'Aphrodite')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')

  const tone =
    seal.status === 'active'
      ? 'var(--low)'
      : seal.status === 'withdrawn'
        ? 'var(--ink-3)'
        : 'var(--crit)'

  return (
    <div
      className="rounded-2xl border p-6 flex flex-col sm:flex-row items-center gap-6"
      style={{
        background: 'var(--panel-2)',
        borderColor: `color-mix(in srgb, ${tone} 45%, var(--line))`,
      }}
    >
      {/* Pressed Wax/Nacre Seal Emblem */}
      <div
        className="w-24 h-24 rounded-full flex flex-col items-center justify-center shrink-0 relative border-2"
        style={{
          borderColor: tone,
          background:
            seal.status === 'active'
              ? 'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.22), transparent 45%), var(--nacre)'
              : seal.status === 'withdrawn'
                ? 'var(--panel)'
                : 'color-mix(in srgb, var(--crit) 18%, var(--panel))',
          color: seal.status === 'active' ? '#14101F' : tone,
        }}
      >
        <span className="font-serif text-2xl font-medium tracking-wider">{mono || 'AP'}</span>
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] mt-0.5">
          {seal.status === 'active' ? 'VERIFIED' : seal.status.toUpperCase()}
        </span>
      </div>

      <div className="flex-1 min-w-0 text-center sm:text-left">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em]" style={{ color: tone }}>
          {seal.status === 'active'
            ? `${seal.document_type ?? 'Signed Record'} · Cryptographically Verified`
            : seal.status === 'withdrawn'
              ? 'Withdrawn by Employer'
              : 'Seal Did Not Verify'}
        </div>

        <h2 className="text-2xl font-serif text-[var(--ink)] mt-1">
          {seal.workspace_name || 'Unknown Workspace'}
        </h2>

        {seal.domain && (
          <div className="text-sm text-[var(--ink-2)] mt-0.5 font-mono">
            {seal.domain} ·{' '}
            <span style={{ color: seal.domain_status === 'verified' ? 'var(--low)' : 'var(--med)' }}>
              {seal.domain_status === 'verified' ? 'domain verified' : 'domain unverified'}
            </span>
          </div>
        )}

        {seal.reason && (
          <p className="text-sm mt-2" style={{ color: tone }}>
            {seal.reason}
          </p>
        )}

        {seal.lookalike_warning && (
          <div className="mt-3 rounded-xl border border-[var(--crit)]/40 bg-[var(--crit)]/10 px-3.5 py-2 text-xs text-[var(--crit)] font-medium">
            {seal.lookalike_warning}
          </div>
        )}

        <div className="flex flex-wrap justify-center sm:justify-start gap-4 mt-3 font-mono text-[11px] text-[var(--ink-3)]">
          <span>Code: {seal.code}</span>
          {seal.candidate_initials && <span>For: {seal.candidate_initials}</span>}
          {seal.issued_at && <span>Issued: {seal.issued_at.slice(0, 10)}</span>}
        </div>
      </div>
    </div>
  )
}
