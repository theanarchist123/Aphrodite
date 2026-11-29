import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  getCandidate,
  overrideStageSpeaker,
  recordConsent,
  uploadHiringStage,
  verifyReferee,
} from '@/lib/hiring-api'
import type { ConsentMethod, HiringStageKind } from '@/lib/hiring-types'
import { Brief } from '@/components/hiring/Brief'
import { ConsentSeal } from '@/components/hiring/ConsentSeal'
import { IdentityThread } from '@/components/hiring/IdentityThread'
import { PassportStamp } from '@/components/hiring/PassportStamp'
import { RefereeCard } from '@/components/hiring/RefereeCard'
import { SpeakerRibbon } from '@/components/hiring/SpeakerRibbon'
import { Panel } from '@/components/ui/Panel'

export function CandidateCasePage() {
  const { id = '' } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const query = useQuery({
    queryKey: ['hiring-candidate', id],
    queryFn: () => getCandidate(id),
    enabled: Boolean(id),
    refetchInterval: (q) => {
      const stages = q.state.data?.stages ?? []
      return stages.some((s) => !s.media_type) ? 1500 : false
    },
  })

  const [selectedStageId, setSelectedStageId] = useState<string | null>(null)
  const [stageKind, setStageKind] = useState<HiringStageKind>('interview')
  const [stageLabel, setStageLabel] = useState('Round 1 Screen')
  const [stageFile, setStageFile] = useState<File | null>(null)
  const [refereeName, setRefereeName] = useState('')
  const [refereeCompany, setRefereeCompany] = useState('')
  const [idLast4, setIdLast4] = useState('')
  const [stageProgressMsg, setStageProgressMsg] = useState<string | null>(null)
  const [stageErr, setStageErr] = useState<string | null>(null)

  const consentMut = useMutation({
    mutationFn: (payload: { method: ConsentMethod; withdrawn?: boolean }) =>
      recordConsent(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hiring-candidate', id] })
    },
  })

  const speakerMut = useMutation({
    mutationFn: ({ stageId, cluster }: { stageId: string; cluster: 0 | 1 }) =>
      overrideStageSpeaker(id, stageId, cluster),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hiring-candidate', id] })
    },
  })

  const refereeMut = useMutation({
    mutationFn: ({ stageId, verified }: { stageId: string; verified: boolean }) =>
      verifyReferee(id, stageId, verified),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hiring-candidate', id] })
    },
  })

  async function onAddStage(e: FormEvent) {
    e.preventDefault()
    if (!stageFile) return
    setStageErr(null)
    setStageProgressMsg('Uploading and queuing media pipeline...')
    try {
      const created = await uploadHiringStage(id, {
        file: stageFile,
        kind: stageKind,
        label: stageLabel.trim() || 'Interview Round',
        referee_name: stageKind === 'reference' ? refereeName.trim() || undefined : undefined,
        referee_company:
          stageKind === 'reference' ? refereeCompany.trim() || undefined : undefined,
        id_last4: stageKind === 'id_document' ? idLast4.trim() || undefined : undefined,
      })

      setStageProgressMsg('Processing forensic checks, embeddings, and round match...')
      // Stream SSE progress cleanly until complete/failed
      const es = new EventSource(`/api/analyze/${encodeURIComponent(created.scan_id)}/events`)
      await new Promise<void>((resolve) => {
        const done = () => {
          es.close()
          resolve()
        }
        const handler = (ev: MessageEvent) => {
          try {
            const parsed = JSON.parse(ev.data) as {
              status?: string
              stage?: string
              message?: string
            }
            if (parsed.message) setStageProgressMsg(parsed.message)
            if (parsed.status === 'complete' || parsed.status === 'failed') done()
          } catch {
            // ignore malformed event chunk
          }
        }
        es.addEventListener('separate', handler)
        es.addEventListener('detect', handler)
        es.addEventListener('examine', handler)
        es.addEventListener('fuse', handler)
        es.addEventListener('report', handler)
        es.addEventListener('embed', handler)
        es.addEventListener('match', handler)
        es.addEventListener('complete', handler)
        es.addEventListener('failed', handler)
        es.onerror = () => {
          es.close()
          resolve()
        }
        setTimeout(done, 25_000)
      })

      setStageFile(null)
      setStageProgressMsg(null)
      setSelectedStageId(created.stage_id)
      await qc.invalidateQueries({ queryKey: ['hiring-candidate', id] })
    } catch (err) {
      setStageProgressMsg(null)
      setStageErr(err instanceof Error ? err.message : 'Failed to process hiring stage.')
    }
  }

  if (query.isLoading) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Loading candidate dossier...
      </div>
    )
  }

  if (query.isError || !query.data) {
    return (
      <div className="wrap py-12 max-w-xl text-center">
        <Panel>
          <h2 className="text-xl font-serif text-[var(--ink)]">Candidate dossier not found</h2>
          <p className="text-sm text-[var(--ink-2)] mt-2">
            {(query.error as Error | undefined)?.message ?? 'Unable to load candidate.'}
          </p>
          <Link to="/hiring" className="aph-btn primary mt-4 inline-flex">
            Return to Dossier Wall
          </Link>
        </Panel>
      </div>
    )
  }

  const c = query.data
  const firstStage = c.stages[0]
  const lastStage = c.stages[c.stages.length - 1]
  const activeStageId = selectedStageId ?? lastStage?.id ?? null
  const activeStage = c.stages.find((s) => s.id === activeStageId) ?? null
  const consentActive = c.consent.recorded && !c.consent.withdrawn_at

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-xs text-[var(--ink-3)]">
            <Link to="/hiring" className="hover:text-[var(--ink)]">
              ← Dossier Wall
            </Link>
            <span>/</span>
            <span>{c.ref}</span>
            <span>·</span>
            <span>{c.pipeline_stage}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif text-[var(--ink)] mt-1">
            {c.display_name}
          </h1>
          <div className="text-sm text-[var(--ink-2)] mt-0.5">{c.role}</div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <ConsentSeal consent={c.consent} />
          <div className="flex gap-2 text-xs">
            {!consentActive ? (
              <button
                type="button"
                onClick={() => consentMut.mutate({ method: 'recorded_notice', withdrawn: false })}
                className="aph-btn primary text-xs"
              >
                Record Notice Consent
              </button>
            ) : (
              <button
                type="button"
                onClick={() => consentMut.mutate({ method: 'recorded_notice', withdrawn: true })}
                className="aph-btn text-xs"
              >
                Withdraw Consent
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Summary Banner */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="eyebrow">Integrity Summary · {c.status.join(' + ')}</div>
            <h2 className="text-2xl font-serif text-[var(--ink)] mt-1">{c.verdict_headline}</h2>
            <p className="text-sm text-[var(--ink-2)] mt-1">{c.summary}</p>
          </div>
          {firstStage && lastStage && firstStage.id !== lastStage.id && (
            <Link
              to={`/hiring/c/${encodeURIComponent(c.id)}/compare/${encodeURIComponent(firstStage.id)}/${encodeURIComponent(lastStage.id)}`}
              className="aph-btn"
            >
              Open First vs Latest Mirror
            </Link>
          )}
        </div>
      </Panel>

      {/* Golden Thread */}
      <Panel
        title="The Golden Thread"
        note="Click a pearl to inspect that round · Click any thread segment to open Mirror"
      >
        <IdentityThread
          candidateId={c.id}
          stages={c.stages}
          links={c.links}
          selectedStageId={activeStageId}
          onSelectStage={setSelectedStageId}
        />
      </Panel>

      {/* Doppelganger Alerts Banner */}
      {c.doppelgangers.length > 0 && (
        <Panel
          title="Linked-Profile Constellation"
          note={`${c.doppelgangers.length} cross-application link${c.doppelgangers.length === 1 ? '' : 's'}`}
          right={
            <Link to="/hiring/alerts" className="aph-btn text-xs">
              Open Constellation & Review
            </Link>
          }
        >
          <div className="flex flex-col gap-2">
            {c.doppelgangers.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div>
                  Matches{' '}
                  <Link
                    to={`/hiring/c/${encodeURIComponent(d.other_candidate_id)}`}
                    className="text-[var(--accent)] hover:underline font-medium"
                  >
                    {d.other_name ?? d.other_ref} ({d.other_ref})
                  </Link>{' '}
                  on {d.modality} ({Math.round(d.similarity * 100)}%)
                </div>
                <span className="font-mono text-xs uppercase text-[var(--ink-2)]">
                  {d.status}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Findings (if any) */}
      {c.findings.length > 0 && (
        <Panel title="Cited Signals" note="Human review required — zero auto-rejection">
          <ul className="flex flex-col gap-2">
            {c.findings.map((f) => (
              <li
                key={f.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-4 py-3 text-sm text-[var(--ink)] flex flex-wrap items-center justify-between gap-2"
              >
                <span>{f.text}</span>
                <span className="font-mono text-[11px] text-[var(--ink-3)]">
                  {f.evidence.join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {/* Selected Stage Inspection & Add Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel
          title={activeStage ? `Stage: ${activeStage.label}` : 'Stage Inspection'}
          note={activeStage ? activeStage.kind.toUpperCase() : undefined}
        >
          {activeStage ? (
            <div className="flex flex-col gap-3 text-sm">
              <div className="grid grid-cols-2 gap-2 font-mono text-xs text-[var(--ink-2)]">
                <div>Face signal: {activeStage.quality.face ?? 'n/a'}</div>
                <div>Voice signal: {activeStage.quality.voice ?? 'n/a'}</div>
                <div>
                  Candidate speech:{' '}
                  {activeStage.quality.candidate_speech_s !== null &&
                  activeStage.quality.candidate_speech_s !== undefined
                    ? `${activeStage.quality.candidate_speech_s.toFixed(1)}s`
                    : 'n/a'}
                </div>
                <div>
                  Detectors:{' '}
                  {activeStage.detectors.some((d) => d.flagged) ? (
                    <span className="text-[var(--crit)]">
                      {activeStage.detectors
                        .filter((d) => d.flagged)
                        .map((d) =>
                          d.score !== null && d.score !== undefined
                            ? `${d.id} (${Math.round(d.score * 100)}%)`
                            : d.id,
                        )
                        .join(', ')}
                    </span>
                  ) : (
                    'none flagged'
                  )}
                </div>
              </div>

              {activeStage.frame_urls.length > 0 && (
                <div className="grid grid-cols-3 gap-2 pt-2">
                  {activeStage.frame_urls.slice(0, 6).map((url, idx) => (
                    <img
                      key={url}
                      src={url}
                      alt={`${activeStage.label} frame ${idx + 1}`}
                      className="w-full h-24 object-cover rounded-lg border border-[var(--line)]"
                    />
                  ))}
                </div>
              )}

              {(activeStage.media_type === 'audio' || activeStage.media_type === 'video') && (
                <SpeakerRibbon
                  turns={activeStage.speaker_turns}
                  candidateSpeechS={activeStage.quality.candidate_speech_s}
                  busy={speakerMut.isPending}
                  onSwapCluster={(cluster) =>
                    speakerMut.mutate({ stageId: activeStage.id, cluster })
                  }
                />
              )}

              {activeStage.kind === 'id_document' && <PassportStamp stage={activeStage} />}

              {activeStage.kind === 'reference' && (
                <RefereeCard
                  stage={activeStage}
                  busy={refereeMut.isPending}
                  onToggleVerify={(verified) =>
                    refereeMut.mutate({ stageId: activeStage.id, verified })
                  }
                />
              )}

              {activeStage.scan_id && (
                <div className="pt-2">
                  <Link
                    to={`/report/${encodeURIComponent(activeStage.scan_id)}`}
                    className="aph-btn text-xs"
                  >
                    Open Full Forensic Scan Report
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-3)]">Select any stage bead on the thread above.</p>
          )}
        </Panel>

        <Panel title="Add Hiring Stage" note="Blocked automatically if consent is absent">
          <form onSubmit={onAddStage} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
                <span>STAGE KIND</span>
                <select
                  value={stageKind}
                  onChange={(e) => setStageKind(e.target.value as HiringStageKind)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
                >
                  <option value="photo">Application Photo</option>
                  <option value="interview">Interview Recording</option>
                  <option value="reference">Reference Call</option>
                  <option value="id_document">Government ID Photo</option>
                  <option value="joining">Day-1 Joining Check</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
                <span>ROUND LABEL</span>
                <input
                  type="text"
                  required
                  value={stageLabel}
                  onChange={(e) => setStageLabel(e.target.value)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
                />
              </label>
            </div>

            {stageKind === 'reference' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Referee name"
                  value={refereeName}
                  onChange={(e) => setRefereeName(e.target.value)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
                />
                <input
                  type="text"
                  placeholder="Company"
                  value={refereeCompany}
                  onChange={(e) => setRefereeCompany(e.target.value)}
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
                />
              </div>
            )}

            {stageKind === 'id_document' && (
              <input
                type="text"
                maxLength={4}
                placeholder="Last 4 digits only (masked, e.g. 8429)"
                value={idLast4}
                onChange={(e) => setIdLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
              />
            )}

            <input
              type="file"
              required
              accept="image/*,video/*,audio/*"
              onChange={(e) => setStageFile(e.target.files?.[0] ?? null)}
              className="text-xs text-[var(--ink-2)] file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-white/10"
            />

            {stageProgressMsg && (
              <div className="font-mono text-xs text-[var(--accent)]">{stageProgressMsg}</div>
            )}
            {stageErr && (
              <div className="rounded-xl border border-[var(--crit)]/40 bg-[var(--crit)]/10 px-3 py-2 text-xs text-[var(--crit)]">
                {stageErr}
              </div>
            )}

            <button
              type="submit"
              disabled={!stageFile || Boolean(stageProgressMsg) || !consentActive}
              className="aph-btn primary self-start"
            >
              {!consentActive
                ? 'Consent Required to Process Media'
                : stageProgressMsg
                  ? 'Processing Stage...'
                  : 'Upload & Link Stage'}
            </button>
          </form>
        </Panel>
      </div>

      <Brief
        candidate={c}
        onUpdated={(next) => qc.setQueryData(['hiring-candidate', id], next)}
        onDeleted={() => {
          qc.invalidateQueries({ queryKey: ['hiring-candidates'] })
          navigate('/hiring')
        }}
      />
    </div>
  )
}
