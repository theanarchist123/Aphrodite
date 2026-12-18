import { useQuery } from '@tanstack/react-query'
import { humanize } from '@/lib/format'
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, ShieldAlert } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow, ProofGlyph } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { fetchPassageJourney, type PassageJourneyResponse } from '@/lib/studio-api'
import { SAMPLE_ROLES } from '@/mocks/master-fixtures'

const SAMPLE_JOURNEY: PassageJourneyResponse = {
  case: {
    id: 'case_arjun',
    ref: 'CASE-0102',
    candidate_name: 'Arjun Menon',
    role_title: 'Backend Engineer',
    stage: 'decision',
    proof_state: {
      presence: 'proven',
      identity: 'resolved',
      ability: 'proven',
      handover: 'open',
    },
    delete_after: null,
  },
  recipe: SAMPLE_ROLES[0]!.recipe,
  evidence: [
    {
      id: 'ev_1',
      kind: 'identity_anchor',
      label: 'Masked Aadhaar (•••• 7164)',
      proof: 'identity',
      step: 'anchor',
      created_at: '2026-11-12T09:15:00Z',
    },
    {
      id: 'ev_2',
      kind: 'presence_phrase',
      label: 'Live Phrase & Head-turn',
      proof: 'presence',
      step: 'presence',
      created_at: '2026-11-12T09:18:00Z',
    },
  ],
  doubts: [
    {
      id: 'dbt_1',
      proof: 'presence',
      status: 'RESOLVED',
      message:
        'Audio dropped briefly on first attempt; resolved with a quick second recording (kintsugi seam).',
      created_at: '2026-11-12T09:17:00Z',
    },
  ],
}

export function PassagePage() {
  const { token = '' } = useParams<{ token: string }>()
  const isSample = token.startsWith('sample_')

  const query = useQuery({
    queryKey: ['passage-journey', token],
    queryFn: async () => (isSample ? SAMPLE_JOURNEY : fetchPassageJourney(token)),
    enabled: Boolean(token),
    refetchOnMount: 'always',
  })

  if (query.isLoading) {
    return (
      <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Loading Application progress…
      </div>
    )
  }

  if (query.isError || !query.data) {
    return (
      <Panel title="Journey unavailable">
        <p className="text-sm text-[var(--ink-2)]">
          {query.error?.message ?? 'Could not load your application.'}
          <button className="aph-btn" onClick={() => void query.refetch()}>Try again</button>
        </p>
      </Panel>
    )
  }

  const { case: c, evidence, doubts } = query.data
  const openDoubts = doubts.filter((d) =>
    ['RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'UNDER_REVIEW'].includes(d.status),
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            The Application progress · {c.ref}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{c.candidate_name}</h1>
          <p className="text-sm text-[var(--ink-2)]">{c.role_title}</p>
        </div>
        <div className="flex items-center gap-3">
          <FourPearlRow proofState={c.proof_state} />
          {query.data.room?.submitted ? (
            <span role="status" className="text-sm text-[var(--low)]">Submitted for review</span>
          ) : <Link
            to={`/p/${encodeURIComponent(token)}/room`}
            className="aph-btn primary"
          >
            {query.data.room?.started ? 'Resume verification' : 'Start verification'} <ArrowRight className="w-3.5 h-3.5" />
          </Link>}
        </div>
      </div>

      {/* Friendly doubt clarification cards — never accusatory */}
      {openDoubts.map((d) => (
        <div
          key={d.id}
          className="rounded-xl border border-[var(--med)]/40 bg-[var(--med)]/10 p-4 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[var(--med)] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">
                Verification clarification requested ({d.proof})
              </p>
              <p className="text-xs text-[var(--ink-2)] mt-1">{d.message}</p>
            </div>
          </div>
          <Link
            to={`/p/${encodeURIComponent(token)}/doubt/${encodeURIComponent(d.id)}`}
            className="px-3.5 py-2 rounded-lg border border-[var(--med)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--med)]/15"
          >
            Respond in Challenge Room
          </Link>
        </div>
      ))}

      {/* Four Proofs as Candidate Pearls */}
      <Panel title="Your verification status" note="Every recorded step is visible to you too">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {(['presence', 'identity', 'ability', 'handover'] as const).map((p) => {
            const st = c.proof_state[p] ?? 'open'
            return (
              <div
                key={p}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-4 flex flex-col items-center text-center gap-2"
              >
                <ProofGlyph state={st} size={28} title={p} />
                <div className="text-xs font-mono uppercase tracking-wider text-[var(--ink-3)]">
                  {p}
                </div>
                <div className="text-xs font-medium text-[var(--ink)] capitalize">
                  {st.replace('_', ' ')}
                </div>
              </div>
            )
          })}
        </div>
      </Panel>

      {/* Recorded evidence timeline */}
      <Panel title="Saved documents and recordings" note={`${evidence.length} item(s) saved for this case`}>
        {evidence.length === 0 ? (
          <p className="text-sm text-[var(--ink-2)]">
            No recordings uploaded yet. Open the Proof Room to submit your masked ID, selfie, and
            live phrase.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {evidence.map((ev) => (
              <li
                key={ev.id}
                className="flex items-center justify-between gap-4 rounded-lg border border-[var(--line)] px-4 py-3 bg-[var(--bg-soft)]"
              >
                <div className="flex items-center gap-3">
                  {ev.flagged || ev.needs_retry ? (
                    <AlertTriangle className="w-4 h-4 text-[var(--med)] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-[var(--low)] shrink-0" />
                  )}
                  <div>
                    <div className="text-sm text-[var(--ink)]">{ev.label}</div>
                    <div className="text-[11px] font-mono text-[var(--ink-3)]">
                      {humanize(ev.proof).replace(/^./, (m) => m.toUpperCase())} · {humanize(ev.kind)}
                      {(ev.flagged || ev.needs_retry) && ' · Clarification or clearer retry advised'}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[var(--ink-3)]">
                  {new Date(ev.created_at).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Privacy & 30-day automatic deletion */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] px-4 py-3 text-xs text-[var(--ink-2)]">
        <span className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[var(--ink-3)]" />
          All personal data auto-deletes cleanly 30 days after case close (or 24h on consent
          withdrawal).
        </span>
        <div className="flex items-center gap-4">
          <Link
            to={`/p/${encodeURIComponent(token)}/offer`}
            className="text-[var(--accent)] hover:underline"
          >
            View Offer
          </Link>
          <Link
            to={`/p/${encodeURIComponent(token)}/data`}
            className="text-[var(--accent)] hover:underline"
          >
            Manage Your Data & Export →
          </Link>
        </div>
      </div>
    </div>
  )
}
