import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { RecipeGlyph } from '@/components/studio/RecipeGlyph'
import { Panel } from '@/components/ui/Panel'
import { createInvite, listRoles } from '@/lib/studio-api'
import { useStudioAuth } from '@/lib/studio-auth'
import { SAMPLE_ROLES } from '@/mocks/master-fixtures'

export function RoleAtlasPage() {
  const { auth, sampleMode } = useStudioAuth()
  const qc = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'paused' | 'closed'>('all')
  const [inviteRoleId, setInviteRoleId] = useState<string | null>(null)
  const [candName, setCandName] = useState('')
  const [candEmail, setCandEmail] = useState('')
  const [inviteResult, setInviteResult] = useState<{
    seal_code: string
    invite_url: string
  } | null>(null)

  const query = useQuery({
    queryKey: ['studio-roles', auth?.workspace.id, sampleMode],
    queryFn: async () => (sampleMode ? { items: SAMPLE_ROLES } : listRoles()),
    enabled: Boolean(auth),
  })

  const inviteMut = useMutation({
    mutationFn: ({ roleId, name, email }: { roleId: string; name: string; email: string }) =>
      createInvite(roleId, { candidate_name: name, candidate_email: email }),
    onSuccess: (res) => {
      setInviteResult({ seal_code: res.seal_code, invite_url: res.invite_url })
      setCandName('')
      setCandEmail('')
      void qc.invalidateQueries({ queryKey: ['studio-roles'] })
    },
  })

  const roles = (query.data?.items ?? []).filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter,
  )

  function onInviteSubmit(e: FormEvent) {
    e.preventDefault()
    if (!inviteRoleId || !candName.trim() || !candEmail.trim()) return
    if (sampleMode) {
      setInviteResult({
        seal_code: 'NW7K-4QPM-2XRA',
        invite_url: '/p/sample_arjun',
      })
      return
    }
    inviteMut.mutate({ roleId: inviteRoleId, name: candName.trim(), email: candEmail.trim() })
  }

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">{auth?.workspace.name} · Role Atlas</div>
          <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">Roles & Proof Recipes</h1>
        </div>
        <Link to="/studio/roles/new" className="aph-btn primary">
          + New role
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'open', 'paused', 'closed'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter(s)}
            className="px-3 py-1.5 rounded-full text-xs font-mono uppercase tracking-[0.08em] border transition"
            style={{
              background: statusFilter === s ? 'var(--panel-2)' : 'transparent',
              borderColor: statusFilter === s ? 'var(--accent)' : 'var(--line)',
              color: statusFilter === s ? 'var(--ink)' : 'var(--ink-2)',
            }}
          >
            {s}
          </button>
        ))}
      </div>

      {roles.length === 0 ? (
        <Panel title="No roles match this filter">
          <p className="text-sm text-[var(--ink-2)]">
            Create your first hiring role from one of five templates and tune its Proof Recipe.
          </p>
          <Link to="/studio/roles/new" className="aph-btn primary mt-3 inline-flex">
            Open Recipe Composer
          </Link>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {roles.map((role) => (
            <Panel key={role.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    {role.team} · {role.location_policy}
                  </div>
                  <h2 className="text-2xl font-serif text-[var(--ink)] mt-1">{role.title}</h2>
                </div>
                <RecipeGlyph steps={role.recipe.steps ?? []} size={46} />
              </div>

              <div className="mt-4 flex flex-wrap gap-3 text-xs font-mono text-[var(--ink-2)]">
                <span>{role.candidates_count ?? 0} candidates</span>
                <span>{role.open_doubts_count ?? 0} open doubts</span>
                <span>~{role.burden_minutes ?? 12} min proof</span>
              </div>

              <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap gap-2">
                <Link to={`/studio/roles/${encodeURIComponent(role.id)}`} className="aph-btn text-xs">
                  Open River
                </Link>
                <Link
                  to={`/studio/roles/${encodeURIComponent(role.id)}/recipe`}
                  className="aph-btn text-xs"
                >
                  Edit Recipe
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setInviteRoleId(role.id)
                    setInviteResult(null)
                  }}
                  className="aph-btn primary text-xs"
                >
                  Invite
                </button>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {inviteRoleId && (
        <Panel
          title="Send Signed Candidate Invitation"
          right={
            <button
              type="button"
              onClick={() => setInviteRoleId(null)}
              className="font-mono text-xs text-[var(--ink-3)]"
            >
              Close
            </button>
          }
        >
          <form onSubmit={onInviteSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Candidate Name</span>
              <input
                type="text"
                required
                value={candName}
                onChange={(e) => setCandName(e.target.value)}
                placeholder="Arjun Menon"
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Candidate Email</span>
              <input
                type="email"
                required
                value={candEmail}
                onChange={(e) => setCandEmail(e.target.value)}
                placeholder="arjun@example.com"
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
              />
            </label>
            <button type="submit" disabled={inviteMut.isPending} className="aph-btn primary">
              {inviteMut.isPending ? 'Signing & Sending...' : 'Sign & Send Invite'}
            </button>
          </form>

          {inviteResult && (
            <div className="mt-4 rounded-xl border border-[var(--low)]/40 bg-[var(--low)]/10 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[var(--low)] uppercase">Invitation Sealed</div>
                <div className="text-[var(--ink)] mt-0.5">
                  Seal code: <strong className="font-mono">{inviteResult.seal_code}</strong> · Passage:{' '}
                  <Link to={inviteResult.invite_url} className="text-[var(--accent)] underline font-mono">
                    {inviteResult.invite_url}
                  </Link>
                </div>
              </div>
              <Link to={`/seal?c=${encodeURIComponent(inviteResult.seal_code)}`} className="aph-btn text-xs">
                Check Seal
              </Link>
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
