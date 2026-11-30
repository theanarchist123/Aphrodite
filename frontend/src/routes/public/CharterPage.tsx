import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { CharterScroll } from '@/components/studio/CharterScroll'
import { Panel } from '@/components/ui/Panel'
import { fetchPublicCharter } from '@/lib/studio-api'
import { SAMPLE_WORKSPACE } from '@/mocks/master-fixtures'

export function CharterPage() {
  const { workspace = '' } = useParams<{ workspace: string }>()

  const query = useQuery({
    queryKey: ['public-charter', workspace],
    queryFn: async () => {
      if (workspace === SAMPLE_WORKSPACE.id) {
        return {
          workspace_id: SAMPLE_WORKSPACE.id,
          name: SAMPLE_WORKSPACE.name,
          domain: SAMPLE_WORKSPACE.domain,
          domain_status: SAMPLE_WORKSPACE.domain_status,
          charter: SAMPLE_WORKSPACE.charter,
          retention_days_after_close: 30,
        }
      }
      return fetchPublicCharter(workspace)
    },
    enabled: Boolean(workspace),
  })

  return (
    <div className="min-h-screen wrap py-8 flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <Pearl size={22} />
          <span className="font-serif text-xl text-[var(--ink)]">Aphrodite</span>
        </Link>
        <Link to="/" className="aph-btn text-xs">
          ← Home
        </Link>
      </div>

      {query.isLoading ? (
        <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
          Loading Hiring Charter...
        </div>
      ) : query.isError || !query.data ? (
        <Panel title="Charter not found">
          <p className="text-sm text-[var(--ink-2)]">
            This employer charter could not be found. Check the link on your invitation.
          </p>
        </Panel>
      ) : (
        <CharterScroll
          workspaceName={query.data.name}
          domain={query.data.domain}
          domainStatus={query.data.domain_status}
          summary={query.data.charter.summary}
          contact={query.data.charter.contact}
          proofsByRole={query.data.charter.proofs_by_role}
          retentionDays={query.data.retention_days_after_close}
        />
      )}
    </div>
  )
}
