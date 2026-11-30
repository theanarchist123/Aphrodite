import { useQuery } from '@tanstack/react-query'
import { FileCheck2, ShieldAlert } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { SpeakerRibbon } from '@/components/hiring/SpeakerRibbon'
import { Panel } from '@/components/ui/Panel'
import { fetchEvidenceExhibit } from '@/lib/studio-api'

export function ExhibitPage() {
  const { id = '', eid = '' } = useParams<{ id: string; eid: string }>()
  const isSample = id.startsWith('case_') || eid.startsWith('ev_')

  const query = useQuery({
    queryKey: ['studio-exhibit', eid],
    queryFn: async () => {
      if (isSample) {
        return {
          id: eid || 'ev_arjun_1',
          case_id: id || 'case_arjun',
          case_ref: 'CASE-0102',
          candidate_name: 'Arjun Menon',
          kind: 'interview',
          label: 'Round 1 Deep Dive Recording',
          proof: 'ability' as const,
          step: 'Round 1 Deep Dive',
          media_path: null,
          quality: { face: 'good', voice: 'good', candidate_speech_s: 42 },
          detectors: [
            { id: 'clip_ai', flagged: false, score: 0.08 },
            { id: 'voice_detector', flagged: false, score: 0.11 },
          ],
          speaker_turns: [{ start: 0, end: 24, speaker: 'candidate', text: 'Partitioned Postgres tables by month.' }],
          metadata: { claim_links: [] },
          captured_at: '2026-11-22T14:00:00Z',
          captured_by: 'priya@northwind.dev',
          delete_after: '2026-12-22T00:00:00Z',
          doubts: [],
          audit_log: [],
        }
      }
      return fetchEvidenceExhibit(eid)
    },
    enabled: Boolean(eid),
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Opening Exhibit Card…
      </div>
    )
  }

  const ex = query.data
  const candidateSpeech =
    typeof ex.quality.candidate_speech_s === 'number' ? ex.quality.candidate_speech_s : null
  const claimLinks = Array.isArray(ex.metadata?.claim_links)
    ? (ex.metadata.claim_links as Array<{ claim_id: string; claim_text: string; excerpt: string }>)
    : []

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Exhibit · {ex.id} · {ex.case_ref}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{ex.label}</h1>
          <p className="text-xs font-mono text-[var(--ink-3)] mt-1">
            {ex.candidate_name} · Captured {new Date(ex.captured_at).toLocaleString()} by{' '}
            {ex.captured_by}
          </p>
        </div>
        <Link
          to={`/studio/cases/${encodeURIComponent(ex.case_id)}`}
          className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)]"
        >
          ← Back to Case Ledger
        </Link>
      </div>

      {/* Media & Speaker Turn Ribbon */}
      {ex.speaker_turns.length > 0 && (
        <SpeakerRibbon
          turns={ex.speaker_turns.map((t, i) => ({
            start: t.start,
            end: t.end,
            speaker: t.speaker === 'candidate' ? 'candidate' : 'interviewer',
            cluster: t.speaker === 'candidate' ? 0 : 1,
            energy: 0.7 - (i % 3) * 0.1,
          }))}
          candidateSpeechS={candidateSpeech}
        />
      )}

      {/* Detectors Summary */}
      <Panel title="Examiner Telemetry" note="Signals assist humans — never automatic rejection">
        {ex.detectors.length === 0 ? (
          <p className="text-sm text-[var(--ink-2)]">No examiner alerts recorded for this artifact.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ex.detectors.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg-soft)] p-3 flex items-center justify-between"
              >
                <span className="font-mono text-xs text-[var(--ink)]">{d.id}</span>
                <span
                  className={`font-mono text-xs ${
                    d.flagged ? 'text-[var(--med)]' : 'text-[var(--low)]'
                  }`}
                >
                  {d.flagged ? 'Review suggested' : 'Consistent'}
                  {typeof d.score === 'number' ? ` (${Math.round(d.score * 100)}%)` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* Claim Links */}
      {claimLinks.length > 0 && (
        <Panel title="Linked Résumé Claims">
          <ul className="flex flex-col gap-2 text-xs">
            {claimLinks.map((lk, idx) => (
              <li key={idx} className="rounded-lg border border-[var(--line)] p-3 bg-[var(--bg-soft)]">
                <div className="font-medium text-[var(--ink)]">{lk.claim_text}</div>
                <div className="text-[var(--ink-3)] mt-1">“{lk.excerpt}”</div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {/* Exhibit Usage & Retention Footer (§7.12) */}
      <div className="rounded-xl border border-[var(--line)] px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ink-2)]">
        <span className="inline-flex items-center gap-2">
          {ex.doubts.length > 0 ? (
            <ShieldAlert className="w-4 h-4 text-[var(--med)]" />
          ) : (
            <FileCheck2 className="w-4 h-4 text-[var(--low)]" />
          )}
          Used in: <strong className="uppercase">{ex.proof}</strong> proof · {ex.doubts.length}{' '}
          doubt(s)
        </span>
        <span className="font-mono text-[11px] text-[var(--ink-3)]">
          Retention:{' '}
          {ex.delete_after ? new Date(ex.delete_after).toLocaleDateString() : '30 days after close'}
        </span>
      </div>
    </div>
  )
}
