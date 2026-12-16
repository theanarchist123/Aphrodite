import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Send, ShieldCheck, XCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Constellation } from '@/components/hiring/Constellation'
import { Panel } from '@/components/ui/Panel'
import { Segmented } from '@/components/ui/Segmented'
import { ProofGlyph } from '@/components/studio/ProofGlyph'
import { humanize } from '@/lib/format'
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
  const [searchParams] = useSearchParams()
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('review') ?? '')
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
  const selected = items.find((d) => d.id === selectedId) ?? items.find((d) => !['RESOLVED', 'DISMISSED'].includes(d.status)) ?? items[0] ?? null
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
          <div className="eyebrow">Doubt Desk</div>
          <h1 className="mt-2">
            Reviews <span className="text-[var(--ink-2)]">that need your attention</span>
          </h1>
        </div>
        <Segmented
          label="Filter doubts by status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={['ALL', 'RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'RESOLVED', 'DISMISSED'].map((st) => ({
            value: st,
            label: st === 'ALL' ? 'All' : humanize(st),
          }))}
        />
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
                  className={`relative text-left rounded-2xl border p-4 flex gap-3 ${
                    active
                      ? 'border-[var(--line-2)] bg-[var(--panel)] shadow-[var(--shadow-md)]'
                      : 'border-transparent hover:bg-[var(--panel)] hover:border-[var(--line)]'
                  }`}
                >
                  {active && <span className="absolute left-0 top-4 bottom-4 w-[3px] rounded-full bg-[var(--accent)]" />}
                  <span className="mt-0.5">
                    <ProofGlyph
                      state={d.status === 'RESOLVED' ? 'resolved' : d.status === 'UNRESOLVED' ? 'unresolved' : d.status === 'DISMISSED' ? 'proven' : 'in_doubt'}
                      size={18}
                    />
                  </span>
                  <span className="min-w-0 flex-1 flex flex-col gap-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[14px] text-[var(--ink)] truncate">{d.candidate_name}</span>
                      <span className="aph-chip !py-0.5 !text-[11px]">{humanize(d.status)}</span>
                    </span>
                    <span className="text-[12.5px] text-[var(--ink-2)]">{humanize(d.type)}</span>
                    <span className="text-[11.5px] text-[var(--ink-3)]">
                      <span className="font-mono">{d.case_ref}</span> · {humanize(d.raised_by)}
                    </span>
                  </span>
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
                title={selected.candidate_name ?? ''}
                note={`${selected.case_ref} · ${selected.role_title} · ${humanize(selected.type)}`}
              >
                {/* 5-Station Rail */}
                <ol aria-label="Resolution path" className="relative grid grid-cols-5 mb-6 pb-6 border-b border-[var(--line)]">
                  <span className="absolute left-[10%] right-[10%] top-[13px] h-[2px] bg-[var(--line-2)]" />
                  <span
                    className="absolute left-[10%] top-[13px] h-[2px] bg-[linear-gradient(90deg,var(--accent),var(--seam))] transition-[width] duration-700"
                    style={{ width: `${(activeIdx / (STATIONS.length - 1)) * 80}%` }}
                  />
                  {STATIONS.map((st, idx) => {
                    const reached = idx <= activeIdx
                    const isCurrent = idx === activeIdx
                    return (
                      <li key={st} className="relative flex flex-col items-center gap-2">
                        <span
                          className={`h-7 w-7 rounded-full border-2 inline-flex items-center justify-center text-[11px] font-mono transition-all duration-500 ${
                            isCurrent
                              ? 'border-[var(--seam)] bg-[var(--panel)] text-[var(--seam)] scale-110 shadow-[0_0_0_6px_color-mix(in_srgb,var(--seam)_15%,transparent)]'
                              : reached
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                                : 'border-[var(--line-2)] bg-[var(--panel)] text-[var(--ink-3)]'
                          }`}
                        >
                          {reached && !isCurrent ? '✓' : idx + 1}
                        </span>
                        <span className={`text-[12px] ${isCurrent ? 'font-medium text-[var(--ink)]' : 'text-[var(--ink-3)]'}`}>{st}</span>
                      </li>
                    )
                  })}
                </ol>

                {/* Sensor Reliability Note (§7.13) */}
                {dismissPct !== null && (
                  <div className="flex items-center gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel-2)] px-4 py-3.5 mb-5">
                    <div className="font-serif text-[38px] leading-none text-[var(--med)]">{dismissPct}%</div>
                    <div className="text-[13px] text-[var(--ink-2)]">
                      of {humanize(selected.raised_by).toLowerCase()} doubts were dismissed by reviewers in the
                      last 90 days. Weigh this sensor accordingly.
                    </div>
                  </div>
                )}

                <p className="text-[15px] leading-relaxed text-[var(--ink)] mb-4">{selected.reason}</p>

                <div className="flex flex-wrap gap-3 text-xs">
                  <Link
                    to={`/studio/cases/${encodeURIComponent(selected.case_id)}`}
                    className="aph-btn !py-2"
                  >
                    Open candidate file →
                  </Link>
                  {selected.evidence_ids[0] && (
                    <Link
                      to={`/studio/cases/${encodeURIComponent(selected.case_id)}/exhibits/${encodeURIComponent(selected.evidence_ids[0])}`}
                      className="aph-btn ghost !py-2"
                    >
                      Inspect the evidence →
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
              {!['RESOLVED', 'DISMISSED', 'UNRESOLVED'].includes(selected.status) && <Panel title="Request an additional check" note="The candidate chooses how to answer">
                <div className="flex flex-col gap-4">
                  {selected.challenge ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-3 text-xs">
                      <div className="font-mono text-[var(--ink-3)]">
                        Challenge sent: {humanize(selected.challenge.type)} · due{' '}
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
                        className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] text-xs text-[var(--ink)]"
                      >
                        {(selected.allowed_challenges.length > 0
                          ? selected.allowed_challenges
                          : ['live_call', 'rerecord_presence', 'explanation']
                        ).map((ch) => (
                          <option key={ch} value={ch}>
                            {humanize(ch)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={12}
                        max={168}
                        value={deadlineHours}
                        onChange={(e) => setDeadlineHours(Number(e.target.value))}
                        className="w-24 px-2.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--panel-2)] text-xs font-mono text-[var(--ink)]"
                      />
                      <span className="text-xs font-mono text-[var(--ink-3)]">hours deadline</span>
                      <button
                        type="button"
                        disabled={challengeMut.isPending}
                        onClick={() => challengeMut.mutate()}
                        className="aph-btn primary"
                      >
                        <Send className="w-3.5 h-3.5" /> Send challenge
                      </button>
                    </div>
                  )}
                </div>
              </Panel>}

              {/* Station 5: Outcome (Resolve / Dismiss / Unresolve) */}
              <Panel
                title="Outcome"
                note="A person decides. Resolving heals the crack in gold."
              >
                {selected.status === 'RESOLVED' ||
                selected.status === 'DISMISSED' ||
                selected.status === 'UNRESOLVED' ? (
                  <div className="flex items-start gap-3 rounded-2xl border border-[color-mix(in_srgb,var(--seam)_45%,transparent)] bg-[color-mix(in_srgb,var(--seam)_8%,transparent)] p-4 text-sm text-[var(--ink)]">
                    <ProofGlyph state={selected.status === 'RESOLVED' ? 'resolved' : selected.status === 'UNRESOLVED' ? 'unresolved' : 'proven'} size={22} />
                    <div>
                      <div className="font-medium">{humanize(selected.status)}</div>
                      <div className="mt-0.5 text-[var(--ink-2)]">{selected.resolution_note ?? 'Recorded'}</div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <textarea
                      rows={3}
                      value={outcomeReason}
                      onChange={(e) => setOutcomeReason(e.target.value)}
                      placeholder="Write a clear human reason before choosing an outcome…"
                      className="w-full p-3.5 text-[14px]"
                    />
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={outcomeReason.trim().length < 4 || outcomeMut.isPending}
                        onClick={() => outcomeMut.mutate('resolve')}
                        className="inline-flex items-center gap-1.5 aph-btn !border-[var(--seam)] disabled:opacity-40"
                      >
                        <ShieldCheck className="w-4 h-4 text-[var(--seam)]" /> Mark resolved
                      </button>
                      <button
                        type="button"
                        disabled={outcomeReason.trim().length < 4 || outcomeMut.isPending}
                        onClick={() => outcomeMut.mutate('dismiss')}
                        className="inline-flex items-center gap-1.5 aph-btn disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Dismiss Sensor Alert
                      </button>
                      <button
                        type="button"
                        disabled={outcomeReason.trim().length < 4 || outcomeMut.isPending}
                        onClick={() => outcomeMut.mutate('unresolve')}
                        className="inline-flex items-center gap-1.5 aph-btn ghost disabled:opacity-40"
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
