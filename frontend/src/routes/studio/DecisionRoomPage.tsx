import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Eye, Lock } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import {
  fetchDecisionRoom,
  recordCaseDecision,
  revealCaseRatings,
  type DecisionRoomResponse,
} from '@/lib/studio-api'
import { SAMPLE_CASES, SAMPLE_ROLES } from '@/mocks/master-fixtures'

export function DecisionRoomPage() {
  const { id = '' } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const isSample = id.startsWith('case_')

  const [sampleRevealed, setSampleRevealed] = useState(false)
  const [reason, setReason] = useState('')

  const query = useQuery({
    queryKey: ['decision-room', id, sampleRevealed],
    queryFn: async (): Promise<DecisionRoomResponse> => {
      if (isSample) {
        const sc = SAMPLE_CASES.find((c) => c.id === id) ?? SAMPLE_CASES[0]!
        const role = SAMPLE_ROLES.find((r) => r.id === sc.role_id) ?? SAMPLE_ROLES[0]!
        const blocked = Object.values(sc.proof_state).some(
          (v) => v === 'in_doubt' || v === 'unresolved',
        )
        return {
          case: {
            id: sc.id,
            ref: sc.ref,
            candidate_name: sc.candidate_name,
            role_title: sc.role_title,
            stage: sc.stage,
            proof_state: sc.proof_state,
            hire_blocked: blocked,
            delete_after: sc.delete_after,
            closed_at: sc.closed_at,
          },
          requirements: role.requirements,
          claims: sc.claims.map((c) => ({
            id: c.id,
            type: c.type,
            text: c.text,
            requirement_ids: c.requirement_ids,
            evidence_status: c.evidence_status,
          })),
          ratings: [
            {
              id: 'rat_1',
              interview_id: 'iv_1',
              step: 'Round 1 Systems',
              interviewer_name: 'Priya Nair',
              sealed: !sampleRevealed,
              submitted_at: '2026-11-24T12:00:00Z',
              scores: sampleRevealed ? { systems: 4 } : null,
              recommendation: sampleRevealed ? 'strong_yes' : null,
              notes: sampleRevealed ? 'Clear explanation of zero-downtime migrations.' : null,
            },
            {
              id: 'rat_2',
              interview_id: 'iv_2',
              step: 'Round 2 Craft',
              interviewer_name: 'Meera Dev',
              sealed: !sampleRevealed,
              submitted_at: '2026-11-25T15:00:00Z',
              scores: sampleRevealed ? { systems: 2 } : null,
              recommendation: sampleRevealed ? 'mixed' : null,
              notes: sampleRevealed ? 'Wanted deeper edge-case rollback details.' : null,
            },
          ],
          disagreements: sampleRevealed ? [{ key: 'systems', min: 2, max: 4, spread: 2 }] : [],
          decision: sc.decision ?? null,
          offer: sc.offer
            ? {
                ...sc.offer,
                seal_status: 'active',
                doc_hash: 'samplehash',
                compensation: 'INR 36 LPA',
                body_text: 'Sample signed offer',
              }
            : null,
        }
      }
      return fetchDecisionRoom(id)
    },
    enabled: Boolean(id),
  })

  const revealMut = useMutation({
    mutationFn: async () => {
      if (isSample) {
        setSampleRevealed(true)
        return null
      }
      return revealCaseRatings(id)
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['decision-room', id] }),
  })

  const decMut = useMutation({
    mutationFn: (outcome: 'hire' | 'dont_hire' | 'hold') =>
      recordCaseDecision(id, { outcome, reason: reason.trim() }),
    onSuccess: () => {
      setReason('')
      void qc.invalidateQueries({ queryKey: ['decision-room', id] })
    },
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Opening Decision Room…
      </div>
    )
  }

  const d = query.data
  const hasSealed = d.ratings.some((r) => r.sealed)

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Decision Room · {d.case.ref} · {d.case.role_title}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{d.case.candidate_name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <FourPearlRow proofState={d.case.proof_state} />
          <Link
            to={`/studio/cases/${encodeURIComponent(d.case.id)}/offer`}
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)]"
          >
            Offer Composer →
          </Link>
          <Link
            to={`/studio/cases/${encodeURIComponent(d.case.id)}/day-one`}
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)]"
          >
            Day One Gate →
          </Link>
        </div>
      </div>

      {/* Hire Blocker Alert when any proof is In Doubt */}
      {d.case.hire_blocked && (
        <div className="rounded-xl border border-[var(--high)]/45 bg-[var(--high)]/10 px-4 py-3 flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2 text-xs text-[var(--ink)]">
            <AlertTriangle className="w-4 h-4 text-[var(--high)]" />
            Resolve or mark doubts before deciding. The Hire action is locked until all open doubts
            are closed.
          </span>
          <Link to="/studio/doubts" className="text-xs font-mono text-[var(--seam)] underline">
            Doubt Desk →
          </Link>
        </div>
      )}

      {/* Signature: The Sealed Reveal */}
      <Panel
        title="The Sealed Reveal"
        note="Ratings open simultaneously so one voice never anchors the room"
      >
        <div className="flex flex-col gap-4">
          {d.ratings.length === 0 ? (
            <p className="text-sm text-[var(--ink-2)]">No interview ratings submitted yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {d.ratings.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-4 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-[var(--ink)]">
                      {r.interviewer_name}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[var(--ink-3)]">
                      {r.step}
                    </span>
                  </div>
                  {r.sealed ? (
                    <div className="py-5 flex items-center justify-center gap-2 text-xs font-mono text-[var(--seam)]">
                      <Lock className="w-4 h-4" /> Sealed until Reveal All
                    </div>
                  ) : (
                    <>
                      <div className="font-mono text-xs text-[var(--low)] uppercase">
                        Recommendation: {r.recommendation?.replace('_', ' ')}
                      </div>
                      <p className="text-xs text-[var(--ink-2)]">{r.notes}</p>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {hasSealed && (
            <div>
              <button
                type="button"
                disabled={revealMut.isPending}
                onClick={() => revealMut.mutate()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
              >
                <Eye className="w-3.5 h-3.5" /> Reveal All Seals Together
              </button>
            </div>
          )}

          {d.disagreements.length > 0 && (
            <div className="rounded-lg border border-[var(--med)]/45 bg-[var(--med)]/10 p-3 text-xs text-[var(--ink)]">
              <strong>Spread highlighted (≥ 2 points):</strong>{' '}
              {d.disagreements
                .map((g) => `${g.key} (${g.min} vs ${g.max})`)
                .join(', ')}{' '}
              — discuss contrasting observations before recording a decision.
            </div>
          )}
        </div>
      </Panel>

      {/* Decision Recording */}
      <Panel title="Human Decision" note="Aphrodite stores a snapshot of the Ledger & revealed ratings">
        {d.decision ? (
          <div className="rounded-xl border border-[var(--seam)]/50 bg-[var(--seam)]/10 p-4 text-sm text-[var(--ink)]">
            Decision: <strong className="uppercase">{d.decision.outcome}</strong> — {d.decision.reason}{' '}
            <span className="font-mono text-xs text-[var(--ink-3)]">
              ({d.decision.decided_by})
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Write the evidence-backed hiring decision rationale…"
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] p-3 text-xs text-[var(--ink)]"
            />
            {decMut.isError && <p className="text-xs text-[var(--high)]">{decMut.error.message}</p>}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={d.case.hire_blocked || reason.trim().length < 4 || decMut.isPending}
                onClick={() => decMut.mutate('hire')}
                className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-40"
              >
                Hire
              </button>
              <button
                type="button"
                disabled={reason.trim().length < 4 || decMut.isPending}
                onClick={() => decMut.mutate('hold')}
                className="px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)] disabled:opacity-40"
              >
                Hold
              </button>
              <button
                type="button"
                disabled={reason.trim().length < 4 || decMut.isPending}
                onClick={() => decMut.mutate('dont_hire')}
                className="px-4 py-2 rounded-lg border border-[var(--high)]/40 text-xs text-[var(--high)] disabled:opacity-40"
              >
                Don&apos;t Hire
              </button>
            </div>
          </div>
        )}
      </Panel>
    </div>
  )
}
