import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CharterScroll } from '@/components/studio/CharterScroll'
import { Panel } from '@/components/ui/Panel'
import {
  addWorkspaceMember,
  fetchWorkspace,
  updateWorkspace,
  verifyWorkspaceDomain,
} from '@/lib/studio-api'
import { useStudioAuth } from '@/lib/studio-auth'
import type { WorkspaceRole } from '@/lib/studio-types'

export function SettingsPage() {
  const { auth, sampleMode, refreshAuth } = useStudioAuth()
  const qc = useQueryClient()

  const wsQ = useQuery({
    queryKey: ['studio-workspace', auth?.workspace.id, sampleMode],
    queryFn: async () => (sampleMode ? auth!.workspace : fetchWorkspace()),
    enabled: Boolean(auth),
  })

  const ws = wsQ.data ?? auth?.workspace
  const [name, setName] = useState(ws?.name ?? '')
  const [domain, setDomain] = useState(ws?.domain ?? '')
  const [charterSummary, setCharterSummary] = useState(ws?.charter?.summary ?? '')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberName, setMemberName] = useState('')
  const [memberRole, setMemberRole] = useState<WorkspaceRole>('interviewer')
  const [msg, setMsg] = useState<string | null>(null)

  const saveWsMut = useMutation({
    mutationFn: () =>
      updateWorkspace({
        name: name.trim() || undefined,
        domain: domain.trim() || undefined,
        charter: { ...ws?.charter, summary: charterSummary.trim() },
      }),
    onSuccess: async () => {
      setMsg('Workspace settings saved.')
      await refreshAuth()
      void qc.invalidateQueries({ queryKey: ['studio-workspace'] })
    },
  })

  const verifyDomMut = useMutation({
    mutationFn: () => verifyWorkspaceDomain({ method: 'dns', simulate_confirm: true }),
    onSuccess: async () => {
      setMsg('Domain verification sealed.')
      await refreshAuth()
      void qc.invalidateQueries({ queryKey: ['studio-workspace'] })
    },
  })

  const addMemMut = useMutation({
    mutationFn: () =>
      addWorkspaceMember({
        email: memberEmail.trim(),
        name: memberName.trim(),
        role: memberRole,
      }),
    onSuccess: () => {
      setMemberEmail('')
      setMemberName('')
      setMsg('Team member updated.')
    },
  })

  if (!ws) return null

  return (
    <div className="wrap py-10 grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      <div className="xl:col-span-2">
        <div className="eyebrow">{ws.name} · Settings</div>
        <h1 className="mt-2">
          Your workspace, <span className="italic text-[var(--ink-3)]">signing key and hiring charter.</span>
        </h1>
      </div>

      {msg && (
        <div className="xl:col-span-2 rounded-xl border border-[var(--low)]/40 bg-[var(--low)]/10 px-4 py-2.5 text-sm text-[var(--low)]">
          {msg}
        </div>
      )}

      <div className="flex flex-col gap-6 min-w-0">
      {/* Workspace & Domain Verification Path */}
      <Panel title="Workspace & 3-Step Domain Verification" note={`Status: ${ws.domain_status.toUpperCase()}`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
            <span>Company Name</span>
            <input
              type="text"
              value={name || ws.name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
            <span>Employer Domain</span>
            <input
              type="text"
              value={domain || ws.domain}
              onChange={(e) => setDomain(e.target.value)}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px] mb-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-2.5">
            1. Add TXT: {ws.verify_token?.slice(0, 18) || 'aphrodite-verify'}
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-2.5">
            2. Cryptographic Key Active (Ed25519)
          </div>
          <div
            className="rounded-xl border p-2.5"
            style={{
              borderColor: ws.domain_status === 'verified' ? 'var(--low)' : 'var(--line)',
              color: ws.domain_status === 'verified' ? 'var(--low)' : 'var(--ink-2)',
            }}
          >
            3. {ws.domain_status === 'verified' ? 'Verified Seal' : 'Awaiting Verification'}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sampleMode || saveWsMut.isPending}
            onClick={() => saveWsMut.mutate()}
            className="aph-btn primary text-xs"
          >
            Save Workspace
          </button>
          <button
            type="button"
            disabled={sampleMode || verifyDomMut.isPending}
            onClick={() => verifyDomMut.mutate()}
            className="aph-btn text-xs"
          >
            {ws.domain_status === 'verified' ? 'Re-verify Domain' : 'Verify Domain (Dev TXT)'}
          </button>
        </div>
      </Panel>

      {/* Team Members */}
      <Panel title="Team & Roles" note="Owner · Recruiter · Manager · Interviewer">
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            if (!sampleMode) addMemMut.mutate()
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <input
            type="email"
            required
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="dev@company.com"
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
          />
          <input
            type="text"
            required
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="Full name"
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
          />
          <select
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as WorkspaceRole)}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
          >
            <option value="interviewer">Interviewer</option>
            <option value="recruiter">Recruiter</option>
            <option value="manager">Hiring Manager</option>
            <option value="owner">Owner</option>
          </select>
          <button type="submit" disabled={sampleMode || addMemMut.isPending} className="aph-btn primary text-xs">
            Add / Update Role
          </button>
        </form>
      </Panel>

      {/* Fixed Data Policy (Read-only) */}
      <Panel title="Data Retention Policy (Fixed)" note="Cannot be extended">
        <p className="text-sm text-[var(--ink-2)]">
          All personal candidate data is deleted cleanly <strong>30 days after case closure</strong>{' '}
          (or 24 hours upon withdrawal). Full Aadhaar numbers are automatically masked in memory
          before saving. Only anonymous counts, redacted audit records, and non-PII signature seals
          remain.
        </p>
      </Panel>
      </div>

      {/* Charter Editor + Live Preview */}
      <Panel title="Public Hiring Charter" note="Linked on every invite" className="xl:sticky xl:top-6">
        <textarea
          rows={3}
          value={charterSummary || ws.charter?.summary || ''}
          onChange={(e) => setCharterSummary(e.target.value)}
          className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-sm text-[var(--ink)] mb-4"
        />
        <CharterScroll
          workspaceName={name || ws.name}
          domain={domain || ws.domain}
          domainStatus={ws.domain_status}
          summary={charterSummary || ws.charter?.summary}
          contact={ws.charter?.contact}
          proofsByRole={ws.charter?.proofs_by_role}
        />
      </Panel>


    </div>
  )
}
