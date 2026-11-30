import { ProofGlyph } from '@/components/studio/ProofGlyph'

export function CharterScroll({
  workspaceName,
  domain,
  domainStatus,
  summary,
  contact,
  proofsByRole,
  retentionDays = 30,
}: {
  workspaceName: string
  domain: string
  domainStatus: string
  summary?: string
  contact?: string
  proofsByRole?: Array<{ role: string; summary: string }>
  retentionDays?: number
}) {
  return (
    <div className="max-w-2xl mx-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 sm:p-8 flex flex-col gap-6">
      <div className="border-b border-[var(--line)] pb-4">
        <div className="eyebrow">Public Hiring Charter · Proof Runs Both Ways</div>
        <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">{workspaceName}</h1>
        <div className="font-mono text-xs text-[var(--ink-3)] mt-1">
          {domain} · {domainStatus === 'verified' ? 'Verified domain' : 'Domain pending verification'}
        </div>
      </div>

      <section className="flex items-start gap-3">
        <ProofGlyph state="proven" size={18} />
        <div>
          <h2 className="font-serif text-xl text-[var(--ink)]">How we use sensors</h2>
          <p className="text-sm text-[var(--ink-2)] mt-1">
            {summary ||
              `${workspaceName} uses Aphrodite to verify presence, identity continuity, and technical depth. Automated sensors only raise doubts and never reject candidates automatically.`}
          </p>
        </div>
      </section>

      {proofsByRole && proofsByRole.length > 0 && (
        <section className="flex items-start gap-3">
          <ProofGlyph state="resolved" size={18} />
          <div className="flex-1">
            <h2 className="font-serif text-xl text-[var(--ink)]">Proofs required by role</h2>
            <ul className="mt-2 flex flex-col gap-1.5 text-sm text-[var(--ink-2)]">
              {proofsByRole.map((item) => (
                <li key={item.role} className="flex justify-between gap-2 border-b border-[var(--line)] pb-1">
                  <span className="font-medium text-[var(--ink)]">{item.role}</span>
                  <span className="font-mono text-xs">{item.summary}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Retention Ruler */}
      <section className="flex items-start gap-3">
        <ProofGlyph state="open" size={18} />
        <div className="flex-1">
          <h2 className="font-serif text-xl text-[var(--ink)]">Fixed {retentionDays}-Day Deletion Ruler</h2>
          <p className="text-sm text-[var(--ink-2)] mt-1">
            Full Aadhaar numbers are masked in memory before any image is written to storage. Once a
            case closes, all personal recordings, ID copies, transcripts, and embeddings are deleted
            within {retentionDays} days (or within 24 hours on withdrawal). Accepted offers with a
            later joining date slim down to a minimal Day One Capsule at day 30.
          </p>
          <div className="mt-3 grid grid-cols-3 text-center font-mono text-[10px] rounded-xl overflow-hidden border border-[var(--line)]">
            <div className="bg-[var(--panel-2)] p-2 text-[var(--ink)]">Active Case</div>
            <div className="bg-[var(--panel-2)] p-2 border-x border-[var(--line)] text-[var(--accent)]">
              Day 30 Capsule Slim-down
            </div>
            <div className="bg-[var(--panel-2)] p-2 text-[var(--low)]">
              Day 30 Full Erasure
            </div>
          </div>
        </div>
      </section>

      <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--ink-3)]">
        <span>Privacy contact: {contact || `privacy@${domain}`}</span>
        <span>Aphrodite Standard Charter v1</span>
      </div>
    </div>
  )
}
