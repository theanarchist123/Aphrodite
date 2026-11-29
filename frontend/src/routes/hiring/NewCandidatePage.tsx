import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createCandidate, recordConsent, uploadHiringStage } from '@/lib/hiring-api'
import type { ConsentMethod, HiringStageKind } from '@/lib/hiring-types'
import { Panel } from '@/components/ui/Panel'

export function NewCandidatePage() {
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState('')
  const [pipelineStage, setPipelineStage] = useState('Applied')

  const [consentRecorded, setConsentRecorded] = useState(true)
  const [consentMethod, setConsentMethod] = useState<ConsentMethod>('recorded_notice')
  const [recordedBy, setRecordedBy] = useState('recruiter')

  const [firstFile, setFirstFile] = useState<File | null>(null)
  const [firstKind, setFirstKind] = useState<HiringStageKind>('photo')
  const [firstLabel, setFirstLabel] = useState('Application Photo')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!displayName.trim() || !role.trim()) {
      setError('Display name and role are required.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const created = await createCandidate({
        display_name: displayName.trim(),
        role: role.trim(),
        pipeline_stage: pipelineStage.trim() || 'Applied',
      })
      if (consentRecorded) {
        await recordConsent(created.id, {
          method: consentMethod,
          recorded_by: recordedBy.trim() || 'recruiter',
        })
      }
      if (firstFile && consentRecorded) {
        await uploadHiringStage(created.id, {
          file: firstFile,
          kind: firstKind,
          label: firstLabel.trim() || 'Application Photo',
        })
      }
      navigate(`/hiring/c/${encodeURIComponent(created.id)}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create candidate dossier.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="wrap py-8 max-w-3xl flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="eyebrow">Aphrodite · New Dossier</div>
          <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">
            Open Candidate Integrity Case
          </h1>
        </div>
        <Link to="/hiring" className="aph-btn">
          ← Dossier Wall
        </Link>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-5">
        <Panel title="1. Candidate Details">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                Candidate Name
              </span>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Maya Lin"
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-[var(--ink)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                Target Role
              </span>
              <input
                type="text"
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Senior ML Engineer"
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-[var(--ink)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                Current Pipeline Stage
              </span>
              <input
                type="text"
                value={pipelineStage}
                onChange={(e) => setPipelineStage(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-[var(--ink)]"
              />
            </label>
          </div>
        </Panel>

        <Panel
          title="2. Consent Seal"
          note="Required before uploading any photo, audio, or video"
        >
          <div className="flex flex-col gap-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={consentRecorded}
                onChange={(e) => setConsentRecorded(e.target.checked)}
                className="mt-1"
              />
              <span className="text-sm text-[var(--ink-2)]">
                Candidate was informed of identity continuity verification and consented under Notice
                v1. Media and vectors are kept strictly within this instance and scheduled for
                deletion after final hiring decision.
              </span>
            </label>

            {consentRecorded && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Consent Method
                  </span>
                  <select
                    value={consentMethod}
                    onChange={(e) => setConsentMethod(e.target.value as ConsentMethod)}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-[var(--ink)]"
                  >
                    <option value="recorded_notice">Recorded Verbal / Call Notice</option>
                    <option value="signed_form">Signed Application Form</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Recorded By
                  </span>
                  <input
                    type="text"
                    value={recordedBy}
                    onChange={(e) => setRecordedBy(e.target.value)}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-[var(--ink)]"
                  />
                </label>
              </div>
            )}
          </div>
        </Panel>

        <Panel title="3. Stage 1 Media (Optional)" note="Requires active consent">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                Stage Kind
              </span>
              <select
                value={firstKind}
                onChange={(e) => setFirstKind(e.target.value as HiringStageKind)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-[var(--ink)]"
              >
                <option value="photo">Application Photo</option>
                <option value="interview">Interview Clip</option>
                <option value="id_document">Govt ID Photo</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                Stage Label
              </span>
              <input
                type="text"
                value={firstLabel}
                onChange={(e) => setFirstLabel(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                File
              </span>
              <input
                type="file"
                accept="image/*,video/*,audio/*"
                disabled={!consentRecorded}
                onChange={(e) => setFirstFile(e.target.files?.[0] ?? null)}
                className="text-xs text-[var(--ink-2)] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-white/10"
              />
            </label>
          </div>
        </Panel>

        {error && (
          <div className="rounded-xl border border-[var(--crit)]/40 bg-[var(--crit)]/10 px-4 py-3 text-sm text-[var(--crit)]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <Link to="/hiring" className="aph-btn">
            Cancel
          </Link>
          <button type="submit" disabled={submitting} className="aph-btn primary">
            {submitting ? 'Creating Dossier...' : 'Create Candidate Dossier'}
          </button>
        </div>
      </form>
    </div>
  )
}
