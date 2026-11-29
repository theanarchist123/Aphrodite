import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listCandidates } from '@/lib/hiring-api'
import type { CandidateStatus } from '@/lib/hiring-types'
import { DossierCard } from '@/components/hiring/DossierCard'
import { Panel } from '@/components/ui/Panel'

const STATUS_TABS: Array<{ value: 'ALL' | CandidateStatus; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'CONSISTENT', label: 'Consistent' },
  { value: 'NEEDS_REVIEW', label: 'Needs Review' },
  { value: 'IDENTITY_BREAK', label: 'Identity Break' },
  { value: 'LINKED', label: 'Linked Alerts' },
]

export function HiringBoardPage() {
  const [statusFilter, setStatusFilter] = useState<'ALL' | CandidateStatus>('ALL')
  const [search, setSearch] = useState('')

  const query = useQuery({
    queryKey: ['hiring-candidates', statusFilter, search],
    queryFn: () => listCandidates({ status: statusFilter, q: search.trim() || undefined }),
  })

  const candidates = query.data?.items ?? []

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Aphrodite · Hiring Integrity</div>
          <h1 className="text-3xl sm:text-4xl font-serif text-[var(--ink)] mt-1">
            Candidate Dossier Wall
          </h1>
          <p className="text-sm text-[var(--ink-2)] mt-1 max-w-2xl">
            Track whether the same person appears from Application Photo through Interview Rounds
            and Onboarding. Aphrodite surfaces biometric signals and never rejects automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/hiring/observatory" className="aph-btn">
            Observatory
          </Link>
          <Link to="/hiring/alerts" className="aph-btn">
            Linked Alerts
          </Link>
          <Link to="/hiring/compare" className="aph-btn">
            Quick Mirror Compare
          </Link>
          <Link to="/hiring/new" className="aph-btn primary">
            + New Candidate
          </Link>
        </div>
      </div>

      {/* Filters */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map((t) => {
              const active = statusFilter === t.value
              return (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setStatusFilter(t.value)}
                  className="px-3 py-1.5 rounded-full text-xs font-mono uppercase tracking-[0.08em] border transition"
                  style={{
                    background: active ? 'var(--panel-2)' : 'transparent',
                    borderColor: active ? 'var(--accent)' : 'var(--line)',
                    color: active ? 'var(--ink)' : 'var(--ink-2)',
                  }}
                >
                  {t.label}
                </button>
              )
            })}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ref (CAN-0001), or role..."
            className="w-full sm:w-72 rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)]"
          />
        </div>
      </Panel>

      {/* Dossier Grid */}
      {query.isLoading ? (
        <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
          Loading candidate dossiers...
        </div>
      ) : candidates.length === 0 ? (
        <Panel>
          <div className="py-10 text-center flex flex-col items-center gap-3">
            <div className="text-lg font-serif text-[var(--ink)]">
              No candidate dossiers match this filter
            </div>
            <p className="text-sm text-[var(--ink-2)] max-w-md">
              Create a new candidate case, record consent notice, and upload an Application Photo or
              Interview recording to begin the Golden Thread.
            </p>
            <div className="flex gap-2 mt-1">
              <Link to="/hiring/new" className="aph-btn primary">
                Create Candidate Dossier
              </Link>
              <Link to="/hiring/compare" className="aph-btn">
                Try Quick Mirror Compare
              </Link>
            </div>
          </div>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {candidates.map((cand) => (
            <DossierCard key={cand.id} candidate={cand} />
          ))}
        </div>
      )}
    </div>
  )
}
