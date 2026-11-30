import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Columns3, Table2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { fetchRoleRiver, moveCaseStage } from '@/lib/studio-api'
import { SAMPLE_CASES, SAMPLE_ROLES } from '@/mocks/master-fixtures'

export function RiverPage() {
  const { id = '' } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const isSample = id.startsWith('role_')

  const [view, setView] = useState<'river' | 'table'>('river')
  const [filter, setFilter] = useState<'all' | 'in_doubt' | 'stuck'>('all')

  const query = useQuery({
    queryKey: ['role-river', id],
    queryFn: async () => {
      if (isSample) {
        const role = SAMPLE_ROLES.find((r) => r.id === id) ?? SAMPLE_ROLES[0]!
        const stages = ['invited', 'proof_room', 'interview', 'decision', 'hired']
        const cases = SAMPLE_CASES.filter((c) => c.role_id === role.id).map((c) => ({
          id: c.id,
          ref: c.ref,
          candidate_name: c.candidate_name,
          stage: c.stage,
          days_in_stage: c.days_in_stage,
          stuck: c.stuck,
          proof_state: c.proof_state,
          open_doubts_count: Object.values(c.proof_state).filter((v) => v === 'in_doubt').length,
          created_at: c.created_at,
        }))
        return {
          role: {
            id: role.id,
            title: role.title,
            team: role.team,
            location_policy: role.location_policy,
            target_days_per_stage: role.target_days_per_stage,
            stages,
          },
          cases,
        }
      }
      return fetchRoleRiver(id)
    },
    enabled: Boolean(id),
  })

  const moveMut = useMutation({
    mutationFn: (args: { caseId: string; stage: string }) =>
      moveCaseStage(args.caseId, args.stage),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['role-river', id] }),
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Loading The River…
      </div>
    )
  }

  const { role, cases } = query.data
  const filtered = cases.filter((c) => {
    if (filter === 'in_doubt') return c.open_doubts_count > 0
    if (filter === 'stuck') return c.stuck
    return true
  })

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            The River · {role.team} · {role.location_policy}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{role.title}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'in_doubt', 'stuck'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-full text-xs font-mono border ${
                filter === f
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--ink)]'
                  : 'border-[var(--line)] text-[var(--ink-3)]'
              }`}
            >
              {f === 'all' ? 'All pearls' : f === 'in_doubt' ? 'In doubt' : 'Stuck'}
            </button>
          ))}
          <div className="flex rounded-lg border border-[var(--line)] overflow-hidden ml-2">
            <button
              type="button"
              onClick={() => setView('river')}
              aria-label="River View"
              className={`px-3 py-1.5 text-xs inline-flex items-center gap-1 ${
                view === 'river' ? 'bg-[var(--bg-soft)] text-[var(--ink)]' : 'text-[var(--ink-3)]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" /> River
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              aria-label="Table View"
              className={`px-3 py-1.5 text-xs inline-flex items-center gap-1 ${
                view === 'table' ? 'bg-[var(--bg-soft)] text-[var(--ink)]' : 'text-[var(--ink-3)]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Table
            </button>
          </div>
        </div>
      </div>

      {view === 'river' ? (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {role.stages.slice(0, 5).map((st) => {
            const stLow = st.toLowerCase().replace(/\s+/g, '_')
            const bankCases = filtered.filter(
              (c) =>
                c.stage.toLowerCase() === st.toLowerCase() ||
                c.stage.toLowerCase() === stLow ||
                (stLow === 'invited' && !role.stages.some((x) => x.toLowerCase() === c.stage.toLowerCase() || x.toLowerCase().replace(/\s+/g, '_') === c.stage.toLowerCase())),
            )
            return (
              <div
                key={st}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const cid = e.dataTransfer.getData('text/plain')
                  if (cid && !isSample) moveMut.mutate({ caseId: cid, stage: st })
                }}
                className="rounded-2xl border border-[var(--line)] bg-[var(--bg-soft)] p-3 flex flex-col gap-3 min-h-64"
              >
                <div className="flex items-center justify-between text-xs font-mono uppercase text-[var(--ink-3)] border-b border-[var(--line)] pb-2">
                  <span>{st.replace('_', ' ')}</span>
                  <span>{bankCases.length}</span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {bankCases.map((c) => (
                    <Link
                      key={c.id}
                      draggable={!isSample}
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', c.id)}
                      to={`/studio/cases/${encodeURIComponent(c.id)}`}
                      className={`rounded-xl border p-3 bg-[var(--bg-deep)] hover:border-[var(--accent)] transition flex flex-col gap-2 ${
                        c.stuck ? 'mt-4 opacity-70 border-dashed' : 'border-[var(--line)]'
                      } ${c.open_doubts_count > 0 ? 'border-[var(--proof-doubt)]' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[var(--ink)] truncate">
                          {c.candidate_name}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--ink-3)]">
                          {c.days_in_stage}d
                        </span>
                      </div>
                      <FourPearlRow proofState={c.proof_state} size={13} />
                    </Link>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <Panel title="Candidates Table">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-[var(--ink-3)] font-mono uppercase">
                  <th className="py-2 pr-4">Candidate</th>
                  <th className="py-2 pr-4">Stage</th>
                  <th className="py-2 pr-4">Proofs</th>
                  <th className="py-2 pr-4">Days in stage</th>
                  <th className="py-2">Doubts</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id} className="border-b border-[var(--line)] last:border-none">
                    <td className="py-2.5 pr-4">
                      <Link
                        to={`/studio/cases/${encodeURIComponent(c.id)}`}
                        className="font-medium text-[var(--ink)] hover:underline"
                      >
                        {c.candidate_name}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{c.stage}</td>
                    <td className="py-2.5 pr-4">
                      <FourPearlRow proofState={c.proof_state} size={13} />
                    </td>
                    <td className="py-2.5 pr-4 font-mono">
                      {c.days_in_stage}d {c.stuck ? '(stuck)' : ''}
                    </td>
                    <td className="py-2.5 font-mono">{c.open_doubts_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  )
}
