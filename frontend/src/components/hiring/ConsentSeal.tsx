import type { ConsentRecord } from '@/lib/hiring-types'

export function ConsentSeal({ consent }: { consent: ConsentRecord }) {
  const withdrawn = Boolean(consent.withdrawn_at)
  const recorded = consent.recorded && !withdrawn

  const tone = withdrawn
    ? 'var(--crit)'
    : recorded
      ? 'var(--low)'
      : 'var(--med)'

  const label = withdrawn
    ? 'CONSENT WITHDRAWN'
    : recorded
      ? 'CONSENT RECORDED'
      : 'CONSENT REQUIRED'

  return (
    <div
      className="inline-flex items-center gap-3 px-3.5 py-2 rounded-xl border"
      style={{
        background: 'var(--panel-2)',
        borderColor: `color-mix(in srgb, ${tone} 45%, var(--line))`,
      }}
    >
      <div
        className="w-7 h-7 rounded-full flex items-center justify-center border text-xs font-mono shrink-0"
        style={{
          color: tone,
          borderColor: tone,
          background: `color-mix(in srgb, ${tone} 14%, transparent)`,
        }}
        aria-hidden="true"
      >
        {recorded ? '✓' : withdrawn ? '✕' : '!'}
      </div>
      <div className="min-w-0">
        <div
          className="font-mono text-[10px] tracking-[0.14em] uppercase"
          style={{ color: tone }}
        >
          {label}
        </div>
        <div className="text-[11px] font-mono text-[var(--ink-2)] truncate">
          {consent.recorded ? (
            <>
              {consent.method === 'signed_form' ? 'Signed form' : 'Recorded notice'} ·{' '}
              {consent.notice_version || 'v1'} · {consent.recorded_by || 'recruiter'}
            </>
          ) : (
            'Record candidate notice or signed consent before uploading media.'
          )}
        </div>
      </div>
    </div>
  )
}
