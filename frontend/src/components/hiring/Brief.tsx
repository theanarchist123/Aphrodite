import { useState, type FormEvent } from 'react'
import {
  addCandidateResponse,
  candidatePdfUrl,
  deleteCandidate,
  recordDecision,
} from '@/lib/hiring-api'
import type { CandidateCase, HiringPlaybookStep } from '@/lib/hiring-types'
import { Panel } from '@/components/ui/Panel'

const URGENCY_GROUPS: Array<{ key: HiringPlaybookStep['urgency']; title: string }> = [
  { key: 'before_next_round', title: 'Before the next round' },
  { key: 'before_offer', title: 'Before the offer' },
  { key: 'on_joining_day', title: 'On joining day' },
]

export function Brief({
  candidate,
  onUpdated,
  onDeleted,
}: {
  candidate: CandidateCase
  onUpdated: (next: CandidateCase) => void
  onDeleted: () => void
}) {
  const [replyFindingId, setReplyFindingId] = useState(candidate.findings[0]?.id ?? '')
  const [replyText, setReplyText] = useState('')
  const [busy, setBusy] = useState(false)
  const [decisionChoice, setDecisionChoice] = useState<
    'hired' | 'rejected' | 'withdrawn' | 'hold'
  >((candidate.decision as 'hired' | 'rejected' | 'withdrawn' | 'hold') || 'hold')
  const [err, setErr] = useState<string | null>(null)

  async function onSubmitReply(e: FormEvent) {
    e.preventDefault()
    if (!replyFindingId || !replyText.trim()) return
    setBusy(true)
    setErr(null)
    try {
      const updated = await addCandidateResponse(
        candidate.id,
        replyFindingId,
        replyText.trim(),
      )
      setReplyText('')
      onUpdated(updated)
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save response.')
    } finally {
      setBusy(false)
    }
  }

  async function onRecordDecision() {
    setBusy(true)
    setErr(null)
    try {
      const updated = await recordDecision(candidate.id, decisionChoice)
      onUpdated(updated)
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to record hiring decision.')
    } finally {
      setBusy(false)
    }
  }

  async function onDeleteNow() {
    setBusy(true)
    setErr(null)
    try {
      await deleteCandidate(candidate.id)
      onDeleted()
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to delete dossier.')
      setBusy(false)
    }
  }

  const responseByFinding = new Map<string, string>()
  for (const r of candidate.responses) {
    responseByFinding.set(r.finding_id, r.text)
  }

  return (
    <div className="flex flex-col gap-6">
      <Panel
        title="Executive Integrity Brief"
        note="Generated from deterministic stage rules"
        right={
          <a
            href={candidatePdfUrl(candidate.id)}
            target="_blank"
            rel="noreferrer"
            className="aph-btn primary text-xs"
          >
            Export PDF Brief
          </a>
        }
      >
        <div className="flex flex-col gap-5">
          <div>
            <h3 className="text-2xl font-serif text-[var(--ink)]">{candidate.verdict_headline}</h3>
            <p className="text-sm text-[var(--ink-2)] mt-1">{candidate.summary}</p>
          </div>

          {/* Candidate Responses attached to findings */}
          {candidate.findings.length > 0 && (
            <div className="flex flex-col gap-3">
              <div className="eyebrow">Cited Signals & Candidate Context</div>
              {candidate.findings.map((f) => (
                <div
                  key={f.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-3.5 text-sm"
                >
                  <div className="text-[var(--ink)]">{f.text}</div>
                  {responseByFinding.has(f.id) && (
                    <div className="mt-2 pl-3 border-l-2 border-[var(--accent)] text-xs text-[var(--ink-2)]">
                      <strong>Candidate note:</strong> {responseByFinding.get(f.id)}
                    </div>
                  )}
                </div>
              ))}

              <form onSubmit={onSubmitReply} className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  value={replyFindingId || candidate.findings[0]?.id || ''}
                  onChange={(e) => setReplyFindingId(e.target.value)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink)] max-w-xs"
                >
                  {candidate.findings.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.evidence.join(' · ') || f.id}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Record candidate explanation or context..."
                  className="flex-1 min-w-[200px] rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink)]"
                />
                <button type="submit" disabled={busy || !replyText.trim()} className="aph-btn text-xs">
                  Save Candidate Note
                </button>
              </form>
            </div>
          )}

          {/* Grouped Playbook */}
          <div className="flex flex-col gap-3">
            <div className="eyebrow">Human Verification Playbook</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {URGENCY_GROUPS.map((grp) => {
                const steps = candidate.playbook.filter((s) => s.urgency === grp.key)
                return (
                  <div
                    key={grp.key}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-3.5 flex flex-col gap-2"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent)]">
                      {grp.title}
                    </div>
                    {steps.length === 0 ? (
                      <div className="text-xs text-[var(--ink-3)]">No extra step required.</div>
                    ) : (
                      steps.map((st, idx) => (
                        <div key={idx} className="text-xs">
                          <div className="font-medium text-[var(--ink)]">{st.title}</div>
                          <div className="text-[var(--ink-2)] mt-0.5">{st.detail}</div>
                        </div>
                      ))
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Decision & Retention Policy */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                Human Decision & Default Deletion Schedule
              </div>
              <div className="text-xs text-[var(--ink-2)] mt-1">
                {candidate.decision ? (
                  <>
                    Recorded decision: <strong className="uppercase">{candidate.decision}</strong> ·
                    Biometrics scheduled for auto-deletion after{' '}
                    <span className="font-mono">{candidate.delete_after || '30d'}</span>
                  </>
                ) : (
                  'Record final hiring decision to trigger automatic 30-day biometric cleanup.'
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={decisionChoice}
                onChange={(e) =>
                  setDecisionChoice(
                    e.target.value as 'hired' | 'rejected' | 'withdrawn' | 'hold',
                  )
                }
                className="rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-xs text-[var(--ink)]"
              >
                <option value="hold">Hold for Review</option>
                <option value="hired">Hired</option>
                <option value="rejected">Not Selected</option>
                <option value="withdrawn">Withdrawn</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={onRecordDecision}
                className="aph-btn text-xs"
              >
                Record Decision
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onDeleteNow}
                className="aph-btn text-xs text-[var(--crit)] border-[var(--crit)]/40"
              >
                Delete Biometrics Now
              </button>
            </div>
          </div>

          {err && <div className="text-xs text-[var(--crit)]">{err}</div>}

          <div className="pt-2 border-t border-[var(--line)] text-center font-mono text-xs text-[var(--ink-3)]">
            Aphrodite does not make hiring decisions.
          </div>
        </div>
      </Panel>
    </div>
  )
}
