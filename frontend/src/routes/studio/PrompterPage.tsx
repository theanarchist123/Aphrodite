import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Lock, Upload } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import {
  fetchInterviewKit,
  markInterviewLadder,
  submitSealedRating,
  uploadInterviewRecording,
  type InterviewKitResponse,
} from '@/lib/studio-api'

type Tab = 'before' | 'during' | 'after'

const SAMPLE_KIT: InterviewKitResponse = {
  interview: {
    id: 'iv_sample',
    case_id: 'case_arjun',
    case_ref: 'CASE-0102',
    candidate_name: 'Arjun Menon',
    role_title: 'Backend Engineer',
    step: 'Round 1 Deep Dive',
    status: 'scheduled',
    proof_state: { presence: 'proven', identity: 'resolved', ability: 'open', handover: 'open' },
  },
  requirements: [{ id: 'req_pg', text: 'PostgreSQL query tuning & zero-downtime migrations' }],
  approved_claims: [
    {
      id: 'cl_1',
      type: 'project',
      text: 'Led zero-downtime Postgres partitioning migration across 400M rows',
      requirement_ids: ['req_pg'],
      evidence_status: 'untested',
      questions: [
        {
          id: 'q_1',
          text: 'Walk through how you executed the zero-downtime migration.',
          ladder: [
            'Rung 1 (Surface): What was your role and scope?',
            'Rung 2 (Mechanism): How did dual-writes or trigger backfill avoid table locks?',
            'Rung 3 (Trade-off): What latency regression occurred and how would you redesign it?',
          ],
          reached_rung: null,
        },
      ],
    },
  ],
  ratings: [],
}

export function PrompterPage() {
  const { id = '' } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const isSample = id.startsWith('iv_sample')

  const [tab, setTab] = useState<Tab>('before')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [running, setRunning] = useState(false)
  const [rec, setRec] = useState<'strong_yes' | 'yes' | 'mixed' | 'no'>('yes')
  const [ratingNotes, setRatingNotes] = useState('')
  const [sealedFeedback, setSealedFeedback] = useState(false)

  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [running])

  const query = useQuery({
    queryKey: ['interview-kit', id],
    queryFn: async () => (isSample ? SAMPLE_KIT : fetchInterviewKit(id)),
    enabled: Boolean(id),
  })

  const markMut = useMutation({
    mutationFn: (args: { questionId: string; rung: 1 | 2 | 3 }) => {
      if (isSample) return Promise.resolve({ id: 'mrk_s', rung: args.rung })
      return markInterviewLadder(id, { question_id: args.questionId, rung: args.rung })
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['interview-kit', id] }),
  })

  const recMut = useMutation({
    mutationFn: (file: File) => uploadInterviewRecording(id, file),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['interview-kit', id] }),
  })

  const rateMut = useMutation({
    mutationFn: async () => {
      if (isSample) return { id: 'rat_s', sealed: true, submitted_at: new Date().toISOString() }
      return submitSealedRating(id, {
        scores: { overall: rec === 'strong_yes' ? 4 : rec === 'yes' ? 3 : rec === 'mixed' ? 2 : 1 },
        recommendation: rec,
        notes: ratingNotes,
      })
    },
    onSuccess: () => {
      setSealedFeedback(true)
      setRatingNotes('')
      void qc.invalidateQueries({ queryKey: ['interview-kit', id] })
    },
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Loading Interview Prompter…
      </div>
    )
  }

  const { interview, approved_claims: claims, ratings } = query.data
  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0')
  const ss = String(elapsedSec % 60).padStart(2, '0')

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Prompter · {interview.step} · {interview.case_ref}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{interview.candidate_name}</h1>
          <p className="text-xs text-[var(--ink-3)]">{interview.role_title}</p>
        </div>
        <div className="flex items-center gap-3">
          <FourPearlRow proofState={interview.proof_state} />
          <Link
            to={`/studio/cases/${encodeURIComponent(interview.case_id)}`}
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)]"
          >
            Case Ledger
          </Link>
        </div>
      </div>

      {/* Before · During · After tabs */}
      <div className="flex gap-2">
        {(['before', 'during', 'after'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t)
              if (t === 'during') setRunning(true)
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-mono uppercase border ${
              tab === t
                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                : 'border-[var(--line)] text-[var(--ink-3)]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Before Tab */}
      {tab === 'before' && (
        <Panel
          title="Before · Approved Claims & Plan"
          note="Only claims approved in Claim Map enter the Prompter"
        >
          {claims.length === 0 ? (
            <p className="text-sm text-[var(--ink-2)]">
              No approved claims yet. Visit{' '}
              <Link
                to={`/studio/cases/${encodeURIComponent(interview.case_id)}/claims`}
                className="text-[var(--accent)] underline"
              >
                Claim Map
              </Link>{' '}
              to approve claims first.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {claims.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-4"
                >
                  <div className="font-mono text-[10px] uppercase text-[var(--ink-3)]">{c.type}</div>
                  <div className="text-sm font-medium text-[var(--ink)] mt-1">{c.text}</div>
                </div>
              ))}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setTab('during')
                    setRunning(true)
                  }}
                  className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
                >
                  Begin Live Interview →
                </button>
              </div>
            </div>
          )}
        </Panel>
      )}

      {/* During Tab: The Depth Ladder */}
      {tab === 'during' && (
        <Panel title="During · The Depth Ladder" note={`Session Timer ${mm}:${ss}`}>
          <div className="flex flex-col gap-5">
            {claims.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-5 flex flex-col gap-4"
              >
                <div className="text-base font-medium text-[var(--ink)]">{c.text}</div>
                {c.questions.map((q) => (
                  <div key={q.id} className="flex flex-col gap-3">
                    <div className="text-sm text-[var(--ink-2)]">{q.text}</div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {q.ladder.map((rungText, idx) => {
                        const rungNum = (idx + 1) as 1 | 2 | 3
                        const active = (q.reached_rung ?? 0) >= rungNum
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => markMut.mutate({ questionId: q.id, rung: rungNum })}
                            className={`text-left rounded-xl border p-3 text-xs transition ${
                              active
                                ? 'border-[var(--seam)] bg-[var(--seam)]/15 text-[var(--ink)]'
                                : 'border-[var(--line)] bg-[var(--bg-deep)] text-[var(--ink-2)] hover:border-[var(--accent)]'
                            }`}
                          >
                            <div className="font-mono text-[10px] uppercase text-[var(--seam)] mb-1">
                              Rung {rungNum}
                            </div>
                            {rungText}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setRunning(false)
                  setTab('after')
                }}
                className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
              >
                Finish & Seal Rating →
              </button>
            </div>
          </div>
        </Panel>
      )}

      {/* After Tab: Recording Upload + Sealed Rating */}
      {tab === 'after' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Panel
            title="Upload Interview Recording"
            note="Automatically checks anchor identity & links transcript answers to claims"
          >
            <div className="flex flex-col gap-4">
              <label className="inline-flex items-center gap-2 self-start px-4 py-2 rounded-lg border border-[var(--line)] text-xs cursor-pointer hover:border-[var(--accent)]">
                <Upload className="w-4 h-4" />
                <span>{recMut.isPending ? 'Processing sensors…' : 'Upload Zoom / Meet Recording'}</span>
                <input
                  type="file"
                  accept="video/*,audio/*,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f && !isSample) recMut.mutate(f)
                  }}
                />
              </label>
              {interview.recording_evidence_id && (
                <Link
                  to={`/studio/cases/${encodeURIComponent(interview.case_id)}/exhibits/${encodeURIComponent(interview.recording_evidence_id)}`}
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] underline"
                >
                  <CheckCircle2 className="w-4 h-4" /> View Exhibit Card →
                </Link>
              )}
            </div>
          </Panel>

          <Panel
            title="Submit Sealed Rating"
            note="Ratings remain sealed & invisible to peers until Decision Room Reveal"
          >
            {sealedFeedback || ratings.some((r) => r.sealed) ? (
              <div className="rounded-xl border border-[var(--seam)]/50 bg-[var(--seam)]/10 p-5 flex items-center gap-3 text-sm text-[var(--ink)]">
                <Lock className="w-5 h-5 text-[var(--seam)] shrink-0" />
                <div>
                  <strong>Rating sealed.</strong> Hidden from everyone until the Hiring Manager clicks
                  Reveal All in Decision Room.
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-2">
                  {(['strong_yes', 'yes', 'mixed', 'no'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRec(r)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono uppercase border ${
                        rec === r
                          ? 'border-[var(--seam)] bg-[var(--seam)]/20 text-[var(--ink)]'
                          : 'border-[var(--line)] text-[var(--ink-3)]'
                      }`}
                    >
                      {r.replace('_', ' ')}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={4}
                  value={ratingNotes}
                  onChange={(e) => setRatingNotes(e.target.value)}
                  placeholder="Evidence-backed observations from the Depth Ladder…"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] p-3 text-xs text-[var(--ink)]"
                />
                <button
                  type="button"
                  disabled={rateMut.isPending}
                  onClick={() => rateMut.mutate()}
                  className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
                >
                  <Lock className="w-3.5 h-3.5" /> Press & Seal Rating
                </button>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  )
}
