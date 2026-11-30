import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Sparkles, Trash2, Upload } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Panel } from '@/components/ui/Panel'
import {
  createInterview,
  extractCaseClaims,
  fetchCaseClaims,
  patchClaim,
  uploadCaseResume,
} from '@/lib/studio-api'
import type { RoleRequirement, StudioClaim } from '@/lib/studio-types'
import { SAMPLE_CASES, SAMPLE_ROLES } from '@/mocks/master-fixtures'

const EVIDENCE_TONE: Record<StudioClaim['evidence_status'], { label: string; color: string }> = {
  untested: { label: 'Untested', color: 'var(--ink-3)' },
  supported: { label: 'Supported', color: 'var(--low)' },
  thin: { label: 'Thin', color: 'var(--med)' },
  contradicted: { label: 'Contradicted', color: 'var(--crit)' },
}

export function ClaimMapPage() {
  const { id = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const isSample = id.startsWith('case_')

  const query = useQuery({
    queryKey: ['case-claims', id],
    queryFn: async () => {
      if (isSample) {
        const sc = SAMPLE_CASES.find((c) => c.id === id) ?? SAMPLE_CASES[0]!
        const role = SAMPLE_ROLES.find((r) => r.id === sc.role_id) ?? SAMPLE_ROLES[0]!
        return {
          case_id: sc.id,
          requirements: role.requirements,
          resume_text:
            'Led zero-downtime Postgres partitioning migration at FinStack across 400M rows.\nBuilt multi-region Kafka consumers with idempotency keys.',
          claims: sc.claims,
        }
      }
      return fetchCaseClaims(id)
    },
    enabled: Boolean(id),
  })

  const [pasteText, setPasteText] = useState('')
  const [reqFilter, setReqFilter] = useState<string>('all')

  const uploadMut = useMutation({
    mutationFn: (opts: { text?: string; file?: File }) => uploadCaseResume(id, opts),
    onSuccess: () => {
      setPasteText('')
      void qc.invalidateQueries({ queryKey: ['case-claims', id] })
    },
  })

  const extractMut = useMutation({
    mutationFn: () => extractCaseClaims(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['case-claims', id] }),
  })

  const patchMut = useMutation({
    mutationFn: (args: { claimId: string; status: 'approved' | 'removed' }) =>
      patchClaim(args.claimId, { status: args.status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['case-claims', id] }),
  })

  const scheduleMut = useMutation({
    mutationFn: async () => {
      if (isSample) return { id: 'iv_sample', case_id: id, step: 'Round 1 Deep Dive', status: 'scheduled' }
      const qIds = (query.data?.claims ?? [])
        .filter((c) => c.status === 'approved')
        .flatMap((c) => c.questions.map((q) => q.id))
      return createInterview(id, { step: 'Round 1 Deep Dive', question_ids: qIds })
    },
    onSuccess: (iv) => {
      navigate(`/studio/interviews/${encodeURIComponent(iv.id)}`)
    },
  })

  const requirements: RoleRequirement[] = query.data?.requirements ?? []
  const claims = (query.data?.claims ?? []).filter((c) => c.status !== 'removed')
  const visibleClaims =
    reqFilter === 'all' ? claims : claims.filter((c) => c.requirement_ids.includes(reqFilter))
  const approvedCount = claims.filter((c) => c.status === 'approved').length

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Claim Map · Marginalia
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">Résumé Claims & Depth Questions</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={`/studio/cases/${encodeURIComponent(id)}`}
            className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)]"
          >
            ← Back to Ledger
          </Link>
          <button
            type="button"
            disabled={approvedCount === 0 || scheduleMut.isPending}
            onClick={() => scheduleMut.mutate()}
            className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-40"
          >
            Open Prompter ({approvedCount} approved) →
          </button>
        </div>
      </div>

      {/* Required Honesty Banner (§7.11) */}
      <div className="rounded-xl border border-[var(--seam)]/40 bg-[var(--seam)]/10 px-4 py-3 text-xs text-[var(--ink)]">
        Claims are suggested by AI from the résumé. Approve only the ones worth testing.{' '}
        <strong>Aphrodite never scores the candidate.</strong>
      </div>

      {/* Requirement Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setReqFilter('all')}
          className={`px-3 py-1 rounded-full text-xs font-mono border ${
            reqFilter === 'all'
              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
              : 'border-[var(--line)] text-[var(--ink-3)]'
          }`}
        >
          All requirements ({claims.length})
        </button>
        {requirements.map((req) => (
          <button
            key={req.id}
            type="button"
            onClick={() => setReqFilter(req.id)}
            className={`px-3 py-1 rounded-full text-xs font-mono border ${
              reqFilter === req.id
                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                : 'border-[var(--line)] text-[var(--ink-3)]'
            }`}
          >
            {req.text}
          </button>
        ))}
      </div>

      {/* Two-Column Marginalia Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Clean Résumé Document */}
        <div className="lg:col-span-6 flex flex-col gap-4">
          <Panel
            title="Candidate Résumé (Untrusted Source Text)"
            note="Uploaded PDF / DOCX / TXT parsed locally; prompt directives stripped"
          >
            {!isSample && (
              <div className="flex flex-wrap items-center gap-3 mb-4 pb-4 border-b border-[var(--line)]">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload PDF / DOCX / TXT</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) uploadMut.mutate({ file: f })
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={!query.data?.resume_text || extractMut.isPending}
                  onClick={() => extractMut.mutate()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {extractMut.isPending ? 'Extracting…' : 'Extract Claims'}
                </button>
              </div>
            )}

            {query.data?.resume_text ? (
              <div className="flex flex-col gap-2 text-sm leading-relaxed text-[var(--ink-2)] font-serif">
                {query.data.resume_text.split('\n').map((line, i) => {
                  const isClaimed = claims.some(
                    (c) =>
                      c.source_sentence &&
                      line.toLowerCase().includes(c.source_sentence.slice(0, 24).toLowerCase()),
                  )
                  return (
                    <p
                      key={i}
                      className={
                        isClaimed
                          ? 'border-b-2 border-[var(--seam)]/70 pb-0.5 text-[var(--ink)]'
                          : ''
                      }
                    >
                      {line}
                    </p>
                  )
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <textarea
                  rows={6}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Paste candidate résumé text or upload a file above…"
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] p-3 text-xs text-[var(--ink)]"
                />
                <button
                  type="button"
                  disabled={pasteText.trim().length < 10 || uploadMut.isPending}
                  onClick={() => uploadMut.mutate({ text: pasteText })}
                  className="self-start px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)]"
                >
                  Save Résumé Text
                </button>
              </div>
            )}
          </Panel>
        </div>

        {/* Right: Marginalia Cards */}
        <div className="lg:col-span-6 flex flex-col gap-3">
          {visibleClaims.length === 0 ? (
            <Panel title="Marginalia">
              <p className="text-sm text-[var(--ink-2)]">
                No claims extracted yet. Upload a résumé and click Extract Claims.
              </p>
            </Panel>
          ) : (
            visibleClaims.map((cl) => {
              const tone = EVIDENCE_TONE[cl.evidence_status]
              return (
                <div
                  key={cl.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-4 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded font-mono text-[10px] uppercase border border-[var(--line)] text-[var(--ink-3)]">
                        {cl.type}
                      </span>
                      <span className="font-mono text-[10px] uppercase" style={{ color: tone.color }}>
                        ● {tone.label}
                      </span>
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-3)]">
                        · {cl.status}
                      </span>
                    </div>

                    {!isSample && (
                      <div className="flex items-center gap-2">
                        {cl.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => patchMut.mutate({ claimId: cl.id, status: 'approved' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--low)]/50 text-[11px] text-[var(--low)] hover:bg-[var(--low)]/10"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => patchMut.mutate({ claimId: cl.id, status: 'removed' })}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--line)] text-[11px] text-[var(--ink-3)] hover:text-[var(--high)]"
                        >
                          <Trash2 className="w-3 h-3" /> Remove
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-sm font-medium text-[var(--ink)]">{cl.text}</p>

                  {cl.questions.length > 0 && (
                    <div className="border-t border-[var(--line)] pt-2.5 flex flex-col gap-1.5 text-xs text-[var(--ink-2)]">
                      <div className="font-mono text-[10px] uppercase text-[var(--ink-3)]">
                        Depth Ladder Question
                      </div>
                      <p className="text-[var(--ink)]">{cl.questions[0]!.text}</p>
                      <ol className="list-decimal pl-4 text-[11px] text-[var(--ink-3)] space-y-0.5">
                        {cl.questions[0]!.ladder.map((rung, rIdx) => (
                          <li key={rIdx}>{rung}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
