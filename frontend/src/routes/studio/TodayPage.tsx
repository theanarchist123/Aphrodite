import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { fetchToday } from '@/lib/studio-api'
import { useStudioAuth } from '@/lib/studio-auth'
import { SAMPLE_CASES, SAMPLE_DOUBTS } from '@/mocks/master-fixtures'

export function TodayPage() {
  const { auth, sampleMode } = useStudioAuth()

  const query = useQuery({
    queryKey: ['studio-today', auth?.workspace.id, sampleMode],
    queryFn: async () => {
      if (sampleMode) {
        const docket = SAMPLE_DOUBTS.filter((d) =>
          ['RAISED', 'CHALLENGE_SENT', 'RESPONDED'].includes(d.status),
        ).map((d) => {
          const c = SAMPLE_CASES.find((cs) => cs.id === d.case_id)
          return {
            id: d.id,
            kind: (d.status === 'RESPONDED' ? 'challenge_response' : 'doubt') as
              | 'doubt'
              | 'challenge_response',
            case_id: d.case_id,
            case_ref: d.case_ref ?? 'CASE',
            candidate_name: d.candidate_name ?? 'Candidate',
            role_title: d.role_title ?? '',
            proof_state: c?.proof_state ?? {
              presence: 'open' as const,
              identity: 'in_doubt' as const,
              ability: 'open' as const,
              handover: 'open' as const,
            },
            reason: d.reason,
            deadline: d.challenge?.deadline ?? null,
            action_label: 'Open in Doubt Desk',
            action_to: '/studio/doubts',
          }
        })
        return {
          docket,
          dial: [],
          recent_resolutions: [
            {
              id: 'aud_1',
              actor: 'priya@northwind.dev',
              action: 'doubt_resolved_kintsugi',
              target: 'CASE-0102 · Arjun Menon',
              at: '2026-11-25T11:30:00Z',
            },
          ],
          open_doubts_count: docket.length,
        }
      }
      return fetchToday()
    },
    enabled: Boolean(auth),
  })

  const data = query.data

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">{auth?.workspace.name} · Today</div>
          <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">
            What needs a human right now
          </h1>
        </div>
        <Link to="/studio/roles/new" className="aph-btn primary">
          + New Role Recipe
        </Link>
      </div>

      {/* Signature 1: Interactive Day Dial */}
      <Panel
        title="The Day Dial"
        note={`08:00 — 20:00 · ${data?.dial.length ?? 0} scheduled event(s)`}
      >
        <div className="relative h-14 rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-4 flex items-center justify-between text-[10px] font-mono text-[var(--ink-3)]">
          <span>08:00</span>
          <span>12:00</span>
          <span>16:00</span>
          <span>20:00</span>
          <div className="absolute inset-x-4 top-1/2 h-px bg-[var(--line-2)] -z-0" />
          {(data?.dial ?? []).map((item, idx) => {
            const leftPct = Math.min(88, 12 + idx * 18)
            const isDeadline = item.kind === 'challenge_deadline'
            return (
              <Link
                key={item.id}
                to={`/studio/cases/${encodeURIComponent(item.case_id)}`}
                title={`${item.label} (${new Date(item.scheduled_at).toLocaleTimeString()})`}
                style={{ left: `${leftPct}%` }}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full border text-[10px] whitespace-nowrap z-10 bg-[var(--bg-deep)] hover:border-[var(--accent)]"
              >
                <span className={isDeadline ? 'text-[var(--med)]' : 'text-[var(--seam)]'}>●</span>{' '}
                {item.label}
              </Link>
            )
          })}
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Signature 2: The Docket */}
        <div className="lg:col-span-2 flex flex-col gap-3">
          <div className="eyebrow">The Docket</div>
          {query.isLoading ? (
            <Panel>
              <div className="py-6 text-center font-mono text-xs text-[var(--ink-3)]">
                Loading today's docket...
              </div>
            </Panel>
          ) : !data?.docket.length ? (
            <Panel>
              <div className="py-12 text-center flex flex-col items-center gap-3">
                <div className="text-2xl font-serif text-[var(--ink)]">
                  Nothing needs you right now.
                </div>
                <p className="text-sm text-[var(--ink-2)] max-w-md">
                  Create a role and invite candidates, or switch to the sample workspace to see how
                  doubts, interviews, and Day One checks appear here.
                </p>
                <Link to="/studio/roles" className="aph-btn mt-1">
                  Open Role Atlas
                </Link>
              </div>
            </Panel>
          ) : (
            data.docket.map((item) => (
              <Panel key={item.id}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-serif text-xl text-[var(--ink)]">
                        {item.candidate_name}
                      </span>
                      <FourPearlRow proofState={item.proof_state} size={15} />
                      <span className="font-mono text-[11px] text-[var(--ink-3)]">
                        {item.case_ref} · {item.role_title}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--ink-2)]">{item.reason}</p>
                  </div>
                  <Link to={item.action_to} className="aph-btn primary text-xs">
                    {item.action_label}
                  </Link>
                </div>
              </Panel>
            ))
          )}
        </div>

        {/* Recent Resolutions */}
        <div className="flex flex-col gap-3">
          <div className="eyebrow">Recent Resolutions</div>
          <Panel>
            {!data?.recent_resolutions.length ? (
              <div className="text-xs font-mono text-[var(--ink-3)]">No recent events.</div>
            ) : (
              <ul className="flex flex-col gap-3 text-xs">
                {data.recent_resolutions.map((ev) => (
                  <li key={ev.id} className="border-b border-[var(--line)] pb-2 last:border-0">
                    <div className="font-medium text-[var(--ink)]">{ev.action}</div>
                    <div className="font-mono text-[10px] text-[var(--ink-3)]">
                      {ev.target || ev.actor}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
