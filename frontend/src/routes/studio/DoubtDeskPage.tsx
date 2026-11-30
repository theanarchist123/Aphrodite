import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Send, ShieldCheck, XCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Constellation } from '@/components/hiring/Constellation'
import { Panel } from '@/components/ui/Panel'
import { actOnDoubt, fetchStudioDoubts, sendDoubtChallenge } from '@/lib/studio-api'
import type { StudioDoubt } from '@/lib/studio-types'
import { SAMPLE_DOUBTS } from '@/mocks/master-fixtures'

const STATIONS = ['Raised', 'Challenge', 'Response', 'Review', 'Outcome'] as const

function currentStationIndex(d: StudioDoubt): number {
  if (d.status === 'RAISED') return 0
  if (d.status === 'CHALLENGE_SENT') return 1
  if (d.status === 'RESPONDED') return 2
  if (d.status === 'UNDER_REVIEW') return 3
  return 4
}

export function DoubtDeskPage() {
  const qc = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [selectedId, setSelectedId] = useState<string>('')
  const [challengeType, setChallengeType] = useState<string>('live_call')
  const [deadlineHours, setDeadlineHours] = useState<number>(72)
  const [outcomeReason, setOutcomeReason] = useState<string>('')
  const [sampleOverride, setSampleOverride] = useState<StudioDoubt[] | null>(null)

  const query = useQuery({
    queryKey: ['studio-doubts', statusFilter],
    queryFn: async () => {
      try {
        return await fetchStudioDoubts(statusFilter === 'ALL' ? undefined : { status: statusFilter })
      } catch {
        const list = sampleOverride ?? SAMPLE_DOUBTS
        const filtered =
          statusFilter === 'ALL' ? list : list.filter((d) => d.status === statusFilter)
        return {
          items: filtered,
          sensor_dismissal_rates: {
            voice_matcher: 0.31,
            face_matcher: 0.24,
            synthetic_examiner: 0.19,
            cross_case_matcher: 0.08,
          },
        }
      }
    },
  })

  const items = query.data?.items ?? []
  const selected = items.find((d) => d.id === selectedId) ?? items[0] ?? null
  const isSample = selected ? selected.id.startsWith('dbt_') : false

  const challengeMut = useMutation({
    mutationFn: async () => {
      if (!selected) return null
      if (isSample) {
        const deadline = new Date(Date.now() + deadlineHours * 3600 * 1000).toISOString()
        setSampleOverride((prev) =>
          (prev ?? SAMPLE_DOUBTS).map((d) =>
            d.id === selected.id
              ? {
                  ...d,
                  status: 'CHALLENGE_SENT',
                  challenge: {
                    id: 'chg_sample',
                    type: challengeType,
                    status: 'SENT',
                    deadline,
                  },
                }
              : d,
          ),
        )
        return { challenge_id: 'chg_sample', status: 'CHALLENGE_SENT', deadline }
      }
      return sendDoubtChallenge(selected.id, {
        type: challengeType,
        deadline_hours: deadlineHours,
      })
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['studio-doubts'] }),
  })

  const outcomeMut = useMutation({
    mutationFn: async (action: 'resolve' | 'dismiss' | 'unresolve') => {
      if (!selected) return null
      const statusMap = {
        resolve: 'RESOLVED',
        dismiss: 'DISMISSED',
        unresolve: 'UNRESOLVED',
      } as const
      if (isSample) {
        setSampleOverride((prev) =>
          (prev ?? SAMPLE_DOUBTS).map((d) =>
            d.id === selected.id
              ? { ...d, status: statusMap[action], resolution_note: outcomeReason.trim() }
              : d,
          ),
        )
        return null
      }
      return actOnDoubt(selected.id, action, outcomeReason.trim())
    },
    onSuccess: () => {
      setOutcomeReason('')
      void qc.invalidateQueries({ queryKey: ['studio-doubts'] })
    },
  })

  const activeIdx = selected ? currentStationIndex(selected) : 0
  const dismissPct =
    selected?.sensor_dismissal_rate != null ? Math.round(selected.sensor_dismissal_rate * 100) : null

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Doubt Desk · The Resolution Path
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">Open Doubts & Fair Challenges</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {['ALL', 'RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'RESOLVED', 'DISMISSED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 rounded-full text-xs font-mono border ${
                statusFilter === st
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] text-[var(--ink-3)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Doubt List */}
        <div className="lg:col-span-4 flex flex-col gap-2.5">
          {items.length === 0 ? (
            <Panel title="All Clear">
              <p className="text-sm text-[var(--ink-2)]">No doubts match this filter.</p>
            </Panel>
          ) : (
            items.map((d) => {
              const active = selected?.id === d.id
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id)
                    if (d.allowed_challenges.length > 0) {
                      setChallengeType(d.allowed_challenges[0]!)
                    }
                  }}
                  className={`text-left rounded-xl border p-3.5 transition flex flex-col gap-1.5 ${
                    active
                      ? 'border-[var(--seam)] bg-[var(--seam)]/10'
                      : 'border-[var(--line)] bg-[var(--bg-soft)] hover:border-[var(--accent)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-[var(--ink)]">
                      {d.candidate_name}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[var(--ink-3)]">
                      {d.status}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-[var(--ink-3)]">
                    {d.case_ref} · {d.proof.toUpperCase()} · {d.raised_by}
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Right: Five-Station Resolution Path */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {selected && (
            <>
              <Panel
                title={`${selected.candidate_name} (${selected.case_ref})`}
                note={`${selected.role_title} · ${selected.type}`}
              >
                {/* 5-Station Rail */}
                <ol
                  aria-label="Resolution Path stations"
                  className="grid grid-cols-5 gap-2 mb-5 pb-4 border-b border-[var(--line)]"
                >
                  {STATIONS.map((st, idx) => {
                    const reached = idx <= activeIdx
                    const isCurrent = idx === activeIdx
                    return (
                      <li
                        key={st}
                        className={`rounded-lg border px-2 py-2 text-center font-mono text-[11px] ${
                          isCurrent
                            ? 'border-[var(--seam)] bg-[var(--seam)]/15 text-[var(--ink)]'
                            : reached
                              ? 'border-[var(--low)]/40 text-[var(--ink)]'
                              : 'border-[var(--line)] text-[var(--ink-3)] opacity-60'
                        }`}
                      >
                        {st}
                      </li>
                    )
                  })}
                </ol>

                {/* Sensor Reliability Note (§7.13) */}
                {dismissPct !== null && (
                  <div className="rounded-lg border border-[var(--med)]/35 bg-[var(--med)]/10 px-3.5 py-2.5 text-xs text-[var(--ink-2)] mb-4">
                    <strong>Sensor history:</strong> {selected.raised_by.replace(/_/g, ' ')} doubts
                    were dismissed <strong>{dismissPct}%</strong> of the time in the last 90 days.
                    Always weigh human context cleanly.
                  </div>
                )}

                <p className="text-sm text-[var(--ink)] mb-4">{selected.reason}</p>

                <div className="flex flex-wrap gap-3 text-xs">
                  <Link
                    to={`/studio/cases/${encodeURIComponent(selected.case_id)}`}
                    className="text-[var(--accent)] underline"
                  >
                    Open Candidate Ledger →
                  </Link>
                  {selected.evidence_ids[0] && (
                    <Link
                      to={`/studio/cases/${encodeURIComponent(selected.case_id)}/exhibits/${encodeURIComponent(selected.evidence_ids[0])}`}
                      className="text-[var(--accent)] underline"
                    >
                      Inspect Exhibit →
                    </Link>
                  )}
                </div>

                {/* Doppelganger Constellation Visualization */}
                {selected.type === 'identity_shared' && (
                  <div className="mt-5 pt-4 border-t border-[var(--line)]">
                    <Constellation
                      nodes={[
                        {
                          id: selected.case_id,
                          ref: selected.case_ref ?? '',
                          display_name: selected.candidate_name ?? '',
                          role: selected.role_title ?? '',
                        },
                        {
                          id: 'case_other',
                          ref: 'CASE-MATCH',
                          display_name: 'Matched Active Case',
                          role: selected.role_title ?? '',
                        },
                      ]}
                      alerts={[
                        {
                          id: selected.id,
                          stage: 'Selfie',
                          source_candidate_id: selected.case_id,
                          source_ref: selected.case_ref,
                          source_name: selected.candidate_name,
                          other_candidate_id: 'case_other',
                          other_ref: 'CASE-MATCH',
                          other_name: 'Matched Active Case',
                          other_stage_id: 'ev_other',
                          modality: 'face',
                          similarity: 0.91,
                          status: 'open',
                          created_at: selected.created_at,
                        },
                      ]}
                      selectedAlertId={selected.id}
                      onSelectAlert={() => {}}
                    />
                  </div>
                )}
              </Panel>

              {/* Station 2/3: Challenge & Candidate Response */}
              <Panel title="Challenge & Candidate Response" note="Gives the candidate a calm exit path">
                <div className="flex flex-col gap-4">
                  {selected.challenge ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-3 text-xs">
                      <div className="font-mono text-[var(--ink-3)]">
                        Challenge sent: {selected.challenge.type.replace(/_/g, ' ')} · Deadline{' '}
                        {new Date(selected.challenge.deadline).toLocaleString()}
                      </div>
                      {selected.challenge.response_text && (
                        <div className="mt-2 text-sm text-[var(--ink)]">
                          Candidate response: “{selected.challenge.response_text}”
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={challengeType}
                        onChange={(e) => setChallengeType(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] text-xs text-[var(--ink)]"
                      >
                        {(selected.allowed_challenges.length > 0
                          ? selected.allowed_challenges
                          : ['live_call', 'rerecord_presence', 'explanation']
                        ).map((ch) => (
                          <option key={ch} value={ch}>
                            {ch.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={12}
                        max={168}
                        value={deadlineHours}
                        onChange={(e) => setDeadlineHours(Number(e.target.value))}
                        className="w-24 px-2.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] text-xs font-mono text-[var(--ink)]"
                      />
                      <span className="text-xs font-mono text-[var(--ink-3)]">hours deadline</span>
                      <button
                        type="button"
                        disabled={challengeMut.isPending}
                        onClick={() => challengeMut.mutate()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
                      >
                        <Send className="w-3.5 h-3.5" /> Send Challenge
                      </button>
                    </div>
                  )}
                </div>
              </Panel>

              {/* Station 5: Outcome (Resolve / Dismiss / Unresolve) */}
              <Panel
                title="Human Outcome"
                note="Resolving fills the stone crack with a gold seam; dismissing updates sensor accuracy"
              >
                {selected.status === 'RESOLVED' ||
                selected.status === 'DISMISSED' ||
                selected.status === 'UNRESOLVED' ? (
                  <div className="rounded-xl border border-[var(--seam)]/55 bg-[var(--seam)]/10 p-4 text-sm text-[var(--ink)]">
                    <strong>{selected.status}</strong> — {selected.resolution_note ?? 'Recorded'}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <textarea
                      rows={3}
                      value={outcomeReason}
                      onChange={(e) => setOutcomeReason(e.target.value)}
                      placeholder="Write a clear human reason before choosing an outcome…"
                      className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] p-3 text-xs text-[var(--ink)]"
                    />
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={outcomeReason.trim().length < 4 || outcomeMut.isPending}
                        onClick={() => outcomeMut.mutate('resolve')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--seam)] bg-[var(--seam)]/15 text-xs font-medium text-[var(--ink)] disabled:opacity-40"
                      >
                        <ShieldCheck className="w-4 h-4 text-[var(--seam)]" /> Resolve (Gold Seam)
                      </button>
                      <button
                        type="button"
                        disabled={outcomeReason.trim().length < 4 || outcomeMut.isPending}
                        onClick={() => outcomeMut.mutate('dismiss')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--low)]/50 text-xs font-medium text-[var(--low)] disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Dismiss Sensor Alert
                      </button>
                      <button
                        type="button"
                        disabled={outcomeReason.trim().length < 4 || outcomeMut.isPending}
                        onClick={() => outcomeMut.mutate('unresolve')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)] disabled:opacity-40"
                      >
                        <XCircle className="w-4 h-4" /> Mark Unresolved
                      </button>
                    </div>
                  </div>
                )}
                {outcomeMut.isError && (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs text-[var(--high)]">
                    <AlertTriangle className="w-3.5 h-3.5" /> {outcomeMut.error.message}
                  </p>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
