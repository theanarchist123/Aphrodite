import { ApiClientError } from '@/lib/api'
import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConsentSeal } from '@/components/hiring/ConsentSeal'
import { PressedSeal } from '@/components/studio/PressedSeal'
import { Panel } from '@/components/ui/Panel'
import {
  fetchPassageLanding,
  submitAccommodation,
  submitPassageConsent,
} from '@/lib/studio-api'
import { SAMPLE_ROLES, SAMPLE_SEAL_RESULTS, SAMPLE_WORKSPACE } from '@/mocks/master-fixtures'

export function InviteLandingPage() {
  const { token = '' } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const isSample = token.startsWith('sample_')
  const query = useQuery({
    queryKey: ['passage-landing', token],
    queryFn: async () => {
      if (isSample) {
        return {
          case: {
            id: 'case_arjun',
            ref: 'CASE-0102',
            candidate_name: 'Arjun Menon',
            role_title: 'Backend Engineer',
            stage: 'invited',
          },
          workspace: {
            id: SAMPLE_WORKSPACE.id,
            name: SAMPLE_WORKSPACE.name,
            domain: SAMPLE_WORKSPACE.domain,
            domain_status: SAMPLE_WORKSPACE.domain_status,
          },
          seal: { ...SAMPLE_SEAL_RESULTS['NW7K-4QPM-2XRA']!, document_type: 'Signed invitation', candidate_initials: 'A.M.' },
          recipe: SAMPLE_ROLES[0]!.recipe,
          burden_minutes: 14,
          consent: { recorded: false, at: undefined },
          safety_notice:
            'Real employers on Aphrodite never ask for money for interviews, training, equipment, or offers.',
        }
      }
      return fetchPassageLanding(token)
    },
    enabled: Boolean(token),
  })

  const [device, setDevice] = useState('laptop_webcam')
  const [connection, setConnection] = useState('broadband')
  const [consentChecked, setConsentChecked] = useState(false)
  const [accOpen, setAccOpen] = useState(false)
  const [accReason, setAccReason] = useState('')
  const [accSent, setAccSent] = useState(false)

  const consentMut = useMutation({
    mutationFn: () => submitPassageConsent(token, { method: 'signed_form', device, connection }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['passage-landing', token] })
      navigate(`/p/${encodeURIComponent(token)}/journey`)
    },
  })

  const accMut = useMutation({
    mutationFn: () =>
      submitAccommodation(token, { reason: accReason.trim(), preferred_alternative: 'live_call' }),
    onSuccess: () => {
      setAccSent(true)
      setAccReason('')
    },
  })

  if (query.isLoading) {
    return <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">Verifying invitation seal...</div>
  }

  if (!query.data) {
    if (!(query.error instanceof ApiClientError && query.error.code === 'invalid_passage_token')) {
      return <Panel title="Unable to reach the invitation service">
        <p role="alert">We could not check this link. Please try again shortly.</p>
        <button className="aph-btn" onClick={() => void query.refetch()}>Try again</button>
      </Panel>
    }
    return (
      <Panel title="Invitation not found">
        <p className="text-sm text-[var(--ink-2)]">
          We could not find this invitation. Please contact the hiring team. Check the seal code directly on{' '}
          <Link to="/seal" className="text-[var(--accent)] underline">
            Seal Check
          </Link>
          .
        </p>
      </Panel>
    )
  }

  const d = query.data
  const withdrawnAt = 'withdrawn_at' in d.consent ? d.consent.withdrawn_at : null
  const blocks = d.recipe.steps?.flatMap((st) => st.blocks) ?? []

  return (
    <div className="flex flex-col gap-6">
      {/* Signature: Seal First */}
      <PressedSeal seal={d.seal} />

      <div className="rounded-xl border border-[var(--med)]/30 bg-[var(--med)]/10 px-4 py-3 text-xs text-[var(--ink)]">
        {d.safety_notice}
      </div>

      <Panel
        title={`Hello ${d.case.candidate_name}`}
        note={`${d.case.role_title} · ${d.case.ref}`}
      >
        <div className="flex flex-col gap-4">
          <div className="text-sm font-medium text-[var(--ink)]">
            What we&apos;ll ask of you (~{d.burden_minutes} minutes self-serve)
          </div>
          <ol className="flex flex-col gap-2">
            {blocks.map((blk, i) => (
              <li
                key={blk.id}
                className="group flex items-center gap-4 rounded-2xl border border-[var(--line)] bg-[var(--panel-2)] px-4 py-3 hover:border-[var(--line-2)] hover:bg-[var(--panel)] hover:-translate-y-px transition"
              >
                <span className="h-8 w-8 shrink-0 rounded-full bg-[var(--panel)] border border-[var(--line)] text-[12px] font-medium text-[var(--ink-2)] inline-flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 text-[14px] text-[var(--ink)]">{blk.label}</span>
                <span className="aph-chip capitalize">{blk.proof}</span>
                <span className="text-[12.5px] text-[var(--ink-3)] w-14 text-right">~{blk.minutes} min</span>
              </li>
            ))}
          </ol>

          <div className="text-xs font-mono text-[var(--ink-3)] pt-2 border-t border-[var(--line)]">
            Aadhaar numbers are masked in memory before saving. All personal data deletes
            automatically 30 days after case close.{' '}
            <Link to={`/charter/${encodeURIComponent(d.workspace.id)}`} className="text-[var(--accent)] underline">
              Read {d.workspace.name}&apos;s Hiring Charter
            </Link>
          </div>
        </div>
      </Panel>

      {/* Consent + Optional Fairness */}
      <Panel title="Your consent">
        <div className="flex flex-col gap-4">
          <ConsentSeal
            consent={{
              recorded: d.consent.recorded,
              method: 'signed_form',
              notice_version: 'v1',
              recorded_by: d.case.candidate_name,
              at: d.consent.at ?? null,
              withdrawn_at: withdrawnAt ?? null,
            }}
          />

          {d.consent.recorded && !withdrawnAt ? (
            <Link to={`/p/${encodeURIComponent(token)}/journey`} className="aph-btn primary self-start">
              View application progress
            </Link>
          ) : <>
          <label className="flex items-start gap-2.5 text-sm text-[var(--ink-2)] cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-1"
            />
            <span>
              I understand what will be recorded, why, and that it is deleted cleanly within 30 days
              of closing (or 24 hours if I withdraw consent).
            </span>
          </label>

          {/* Optional fairness telemetry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--line)]">
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Optional: Device (fairness audit)</span>
              <select
                value={device}
                onChange={(e) => setDevice(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink)]"
              >
                <option value="laptop_webcam">Laptop webcam</option>
                <option value="phone_camera">Phone camera</option>
                <option value="external_usb">External camera / mic</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Optional: Connection quality</span>
              <select
                value={connection}
                onChange={(e) => setConnection(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink)]"
              >
                <option value="broadband">Home broadband</option>
                <option value="mobile_4g">Mobile 4G/5G</option>
                <option value="low_bandwidth">Low / unstable link</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            disabled={!consentChecked || consentMut.isPending}
            onClick={() => {
              if (isSample) {
                navigate(`/p/${encodeURIComponent(token)}/journey`)
              } else {
                consentMut.mutate()
              }
            }}
            className="aph-btn primary self-start"
          >
            {consentMut.isPending ? 'Recording Consent...' : 'Agree and continue'}
          </button>
          {consentMut.isError && <p role="alert">{consentMut.error.message}</p>}
          </>}
        </div>
      </Panel>

      {/* Alternative route */}
      <div className="text-center">
        <button
          type="button"
          onClick={() => setAccOpen((v) => !v)}
          className="text-xs font-mono text-[var(--ink-2)] hover:text-[var(--ink)] underline"
        >
          Can&apos;t use a camera or microphone, or need adjustments?
        </button>

        {accOpen && (
          <Panel className="mt-3 text-left" title="Request an Alternative Format">
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                if (isSample) {
                  setAccSent(true)
                  return
                }
                accMut.mutate()
              }}
              className="flex flex-col gap-3"
            >
              <textarea
                rows={2}
                required
                value={accReason}
                onChange={(e) => setAccReason(e.target.value)}
                placeholder="Tell the hiring team what adjustment helps (e.g. live phone call or screen-reader friendly format)."
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
              />
              {accSent && (
                <div className="text-xs font-mono text-[var(--low)]">
                  Request sent. The recruiter has been notified to arrange an alternative path.
                </div>
              )}
              <button type="submit" disabled={accMut.isPending} className="aph-btn self-start text-xs">
                Send Adjustment Request
              </button>
            </form>
          </Panel>
        )}
      </div>
    </div>
  )
}
