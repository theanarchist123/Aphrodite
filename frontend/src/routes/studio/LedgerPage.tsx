import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, FileCheck2, Lock, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow, ProofGlyph } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import {
  fetchStudioCase,
  waiveCaseProof,
  type StudioCaseDetailResponse,
} from '@/lib/studio-api'
import type { ProofKind } from '@/lib/studio-types'
import { SAMPLE_CASES, SAMPLE_DOUBTS } from '@/mocks/master-fixtures'

const PILLARS: Array<{ kind: ProofKind; title: string; subtitle: string }> = [
  { kind: 'presence', title: 'Presence', subtitle: 'Live unguessable phrase & head turn' },
  { kind: 'identity', title: 'Identity', subtitle: 'Masked ID anchor matched across stages' },
  { kind: 'ability', title: 'Ability', subtitle: 'Claim Map, Depth Ladder & work samples' },
  { kind: 'handover', title: 'Handover', subtitle: 'Day One confirmation gate' },
]

export function LedgerPage() {
  const { id = '' } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const isSample = id.startsWith('case_')

  const query = useQuery({
    queryKey: ['studio-case', id],
    queryFn: async (): Promise<StudioCaseDetailResponse> => {
      if (isSample) {
        const sc = SAMPLE_CASES.find((c) => c.id === id) ?? SAMPLE_CASES[0]!
        return {
          case: sc,
          id_document: {
            id: 'iddoc_sample',
            type: 'aadhaar',
            last4: '7164',
            mask_method: 'ocr_verhoeff',
            mask_verified: true,
            masked_image_url: '',
          },
          evidence: sc.evidence,
          doubts: SAMPLE_DOUBTS.filter((d) => d.case_id === sc.id),
          audit_log: [
            {
              id: 'aud_1',
              actor: sc.candidate_email,
              action: 'id_anchor_confirmed',
              target: 'aadhaar:****7164',
              at: sc.created_at,
            },
          ],
        }
      }
      return fetchStudioCase(id)
    },
    enabled: Boolean(id),
  })

  const [waiveTarget, setWaiveTarget] = useState<ProofKind | null>(null)
  const [waiveReason, setWaiveReason] = useState('')

  const waiveMut = useMutation({
    mutationFn: () =>
      waiveCaseProof(id, {
        proof: waiveTarget!,
        reason: waiveReason.trim(),
      }),
    onSuccess: () => {
      setWaiveTarget(null)
      setWaiveReason('')
      void qc.invalidateQueries({ queryKey: ['studio-case', id] })
    },
  })

  if (query.isLoading) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Opening Ledger…
      </div>
    )
  }

  if (query.isError || !query.data) {
    return (
      <div className="wrap py-8">
        <Panel title="Case not found">
          <p className="text-sm text-[var(--ink-2)]">
            This case does not exist in your active workspace or has passed its 30-day retention
            window.
          </p>
        </Panel>
      </div>
    )
  }

  const {
    case: c,
    id_document: idDoc,
    evidence,
    doubts,
    comparisons = [],
    audit_log: auditLog,
  } = query.data
  const openDoubts = doubts.filter((d) =>
    ['RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'UNDER_REVIEW'].includes(d.status),
  )

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      {/* Header + Studio Cross-links */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            {c.ref} · {c.role_title}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{c.candidate_name}</h1>
          <p className="text-xs font-mono text-[var(--ink-3)] mt-1">{c.candidate_email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <FourPearlRow proofState={c.proof_state} />
          <Link
            to={`/studio/cases/${encodeURIComponent(c.id)}/claims`}
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)] hover:border-[var(--accent)]"
          >
            Claim Map
          </Link>
          <Link
            to={`/studio/cases/${encodeURIComponent(c.id)}/decide`}
            className="px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
          >
            Decision Room →
          </Link>
        </div>
      </div>

      {openDoubts.length > 0 && (
        <div className="rounded-xl border border-[var(--med)]/45 bg-[var(--med)]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm text-[var(--ink)]">
            <AlertTriangle className="w-4 h-4 text-[var(--med)]" />
            <span>
              {openDoubts.length} open doubt(s) require resolution or waiver before hiring.
            </span>
          </div>
          <Link
            to="/studio/doubts"
            className="text-xs font-mono text-[var(--seam)] underline"
          >
            Open Doubt Desk →
          </Link>
        </div>
      )}

      {/* Signature Visual: The Four Pillars */}
      <section aria-label="The Four Pillars">
        <h2 className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)] mb-3">
          The Four Pillars
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {PILLARS.map((pillar) => {
            const pState = c.proof_state[pillar.kind] ?? 'open'
            const stones = evidence.filter((ev) => ev.proof === pillar.kind)
            const pillarDoubts = doubts.filter((d) => d.proof === pillar.kind)
            const hasKintsugi = pState === 'resolved'
            const hasCrack = pState === 'in_doubt'

            return (
              <div
                key={pillar.kind}
                className="rounded-2xl border p-4 flex flex-col justify-between gap-4 relative overflow-hidden"
                style={{
                  borderColor: hasKintsugi
                    ? 'var(--seam)'
                    : hasCrack
                      ? 'var(--proof-doubt)'
                      : 'var(--line)',
                  background: 'var(--bg-soft)',
                }}
              >
                {hasKintsugi && (
                  <div
                    aria-hidden="true"
                    className="h-1 w-full rounded-full"
                    style={{
                      background:
                        'linear-gradient(90deg, transparent, var(--seam), var(--seam-light), transparent)',
                    }}
                  />
                )}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg text-[var(--ink)]">{pillar.title}</span>
                    <ProofGlyph state={pState} size={22} title={pillar.title} />
                  </div>
                  <p className="text-xs text-[var(--ink-3)] mt-1">{pillar.subtitle}</p>
                  <div className="text-[11px] font-mono uppercase mt-2 text-[var(--ink-2)]">
                    State: {pState.replace('_', ' ')}
                  </div>
                </div>

                {/* Stones filling the pillar */}
                <div className="flex flex-col gap-2">
                  {stones.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[var(--line)] px-3 py-4 text-center text-[11px] font-mono text-[var(--ink-3)]">
                      Awaiting stone
                    </div>
                  ) : (
                    stones.map((st) => {
                      const stFlagged = st.detectors.some((d) => d.flagged)
                      const noFace = st.quality?.face === 'unavailable'
                      return (
                        <Link
                          key={st.id}
                          to={`/studio/cases/${encodeURIComponent(c.id)}/exhibits/${encodeURIComponent(st.id)}`}
                          className="rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] px-3 py-2 text-xs hover:border-[var(--accent)] transition"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="font-medium text-[var(--ink)] truncate">{st.label}</div>
                            {(stFlagged || noFace) && (
                              <span className="font-mono text-[10px] text-[var(--high)] shrink-0">
                                {stFlagged ? 'Flagged' : 'No face'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--ink-3)]">
                            {st.kind}
                          </div>
                        </Link>
                      )
                    })
                  )}
                  {pillarDoubts.map((db) => (
                    <div
                      key={db.id}
                      className="rounded-lg border border-[var(--med)]/35 bg-[var(--med)]/10 px-2.5 py-1.5 text-[11px] text-[var(--ink-2)]"
                    >
                      {db.status.toLowerCase() === 'resolved' ? 'Kintsugi resolved: ' : 'Doubt: '}
                      {db.reason}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setWaiveTarget(pillar.kind)}
                  className="text-left text-[11px] font-mono text-[var(--ink-3)] hover:text-[var(--ink)] underline"
                >
                  Record reasoned waiver
                </button>
              </div>
            )
          })}
        </div>
      </section>

      {/* Reasoned Waiver Modal Strip */}
      {waiveTarget && (
        <Panel
          title={`Waive ${waiveTarget.toUpperCase()} Proof`}
          note="Every manual waiver is stamped on the audit trail"
        >
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={waiveReason}
              onChange={(e) => setWaiveReason(e.target.value)}
              placeholder="Explain accommodation or verified in-person check…"
              className="flex-1 min-w-64 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] text-xs text-[var(--ink)]"
            />
            <button
              type="button"
              disabled={waiveReason.trim().length < 4 || waiveMut.isPending}
              onClick={() => waiveMut.mutate()}
              className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-40"
            >
              Confirm Waiver
            </button>
            <button
              type="button"
              onClick={() => setWaiveTarget(null)}
              className="px-3 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)]"
            >
              Cancel
            </button>
          </div>
        </Panel>
      )}

      {/* Golden Thread + Privacy/Audit Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Panel title="The Golden Thread" note="Ordered evidence stones across rounds">
            {evidence.length === 0 ? (
              <p className="text-sm text-[var(--ink-2)]">No evidence collected yet.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {evidence.map((ev, idx) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-4 rounded-xl border border-[var(--line)] px-4 py-3 bg-[var(--bg-deep)]"
                  >
                    <div>
                      <div className="text-xs font-mono text-[var(--ink-3)]">
                        #{idx + 1} · {ev.proof.toUpperCase()} · {ev.step}
                      </div>
                      <div className="text-sm font-medium text-[var(--ink)]">{ev.label}</div>
                    </div>
                    <Link
                      to={`/studio/cases/${encodeURIComponent(c.id)}/exhibits/${encodeURIComponent(ev.id)}`}
                      className="text-xs font-mono text-[var(--accent)] hover:underline"
                    >
                      Inspect Exhibit →
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          {comparisons.length > 0 && (
            <Panel title="Biometric Match Checks" note={`${comparisons.length} comparison(s)`}>
              <ul className="flex flex-col gap-2 text-xs">
                {comparisons.map((cmp) => {
                  const toneColor =
                    cmp.band === 'mismatch'
                      ? 'var(--crit)'
                      : cmp.band === 'match'
                        ? 'var(--low)'
                        : 'var(--med)'
                  return (
                    <li
                      key={cmp.id}
                      className="rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono">
                        <span className="uppercase text-[var(--ink)]">{cmp.modality}</span>
                        <span style={{ color: toneColor }}>
                          {cmp.similarity != null ? `${Math.round(cmp.similarity * 100)}% ` : ''}
                          ({cmp.band})
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--ink-3)] truncate mt-0.5">
                        {cmp.label_a ?? 'Anchor'} vs {cmp.label_b ?? 'Upload'}
                      </div>
                      {cmp.quality_note && (
                        <div className="text-[10px] text-[var(--ink-2)] mt-0.5">
                          {cmp.quality_note}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Panel>
          )}

          <Panel title="Consent, Privacy & ID Anchor">
            <div className="flex flex-col gap-3 text-xs text-[var(--ink-2)]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[var(--low)]" />
                <span>
                  Consent: {c.consent_recorded ? 'Recorded' : 'Pending candidate agreement'}
                </span>
              </div>
              {idDoc ? (
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[var(--seam)]" />
                  <span>
                    {idDoc.type.toUpperCase()} masked (•••• {idDoc.last4}) · {idDoc.mask_method}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[var(--ink-3)]">
                  <Lock className="w-4 h-4" />
                  <span>No masked ID document confirmed yet</span>
                </div>
              )}
              <div className="text-[11px] font-mono text-[var(--ink-3)] pt-2 border-t border-[var(--line)]">
                Auto-deletion: {c.delete_after ? new Date(c.delete_after).toLocaleDateString() : '30 days after case close'}
              </div>
            </div>
          </Panel>

          <Panel title="Audit Trail" note={`${auditLog.length} recorded event(s)`}>
            <ul className="flex flex-col gap-2 text-xs">
              {auditLog.slice(0, 8).map((a) => (
                <li key={a.id} className="border-b border-[var(--line)] pb-1.5 last:border-none">
                  <div className="font-mono text-[var(--ink)]">{a.action}</div>
                  <div className="text-[11px] text-[var(--ink-3)]">
                    {a.actor} · {new Date(a.at).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  )
}
