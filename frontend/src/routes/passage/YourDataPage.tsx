import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Trash2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { CharterScroll } from '@/components/studio/CharterScroll'
import { Panel } from '@/components/ui/Panel'
import {
  fetchPassageDataInventory,
  requestPassageDataDeletion,
} from '@/lib/studio-api'

export function YourDataPage() {
  const { token = '' } = useParams<{ token: string }>()
  const qc = useQueryClient()
  const isSample = token.startsWith('sample_')

  const query = useQuery({
    queryKey: ['passage-data', token],
    queryFn: async () => {
      if (isSample) {
        return {
          case: {
            id: 'case_arjun',
            ref: 'CASE-0102',
            candidate_name: 'Arjun Menon',
            role_title: 'Backend Engineer',
            slim_due_at: null,
            slimmed_at: null,
            delete_after: '2026-12-28T00:00:00Z',
            closed_at: null,
          },
          consent: { recorded: true, recorded_at: '2026-11-20T10:00:00Z', withdrawn_at: null },
          id_document: {
            type: 'aadhaar',
            last4: '7164',
            mask_method: 'ocr_verhoeff',
            mask_verified: true,
          },
          evidence: [
            {
              id: 'ev_1',
              kind: 'identity_anchor',
              label: 'Masked Aadhaar (•••• 7164)',
              proof: 'identity' as const,
              created_at: '2026-11-20T10:05:00Z',
            },
          ],
        }
      }
      return fetchPassageDataInventory(token)
    },
    enabled: Boolean(token),
  })

  const delMut = useMutation({
    mutationFn: () => requestPassageDataDeletion(token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['passage-data', token] }),
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Loading Your Data Inventory…
      </div>
    )
  }

  const d = query.data

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Your Data · The Inventory · {d.case.ref}
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">{d.case.candidate_name}</h1>
        </div>
        <Link
          to={`/p/${encodeURIComponent(token)}/journey`}
          className="text-xs text-[var(--accent)] underline"
        >
          ← Back to Path of Pearls
        </Link>
      </div>

      <CharterScroll
        workspaceName="Your Retention Ruler"
        domain="auto-erasure"
        domainStatus="verified"
      />

      <Panel title="Stored Items & Actions" note="Export everything or trigger 24-hour erasure">
        <div className="flex flex-col gap-4">
          <div className="text-xs font-mono text-[var(--ink-2)]">
            Scheduled deletion:{' '}
            <strong>
              {d.case.delete_after
                ? new Date(d.case.delete_after).toLocaleString()
                : '30 days after case close'}
            </strong>
          </div>

          {d.id_document && (
            <div className="text-xs text-[var(--ink)]">
              Masked ID: {d.id_document.type.toUpperCase()} (•••• {d.id_document.last4}) · Verified{' '}
              {d.id_document.mask_verified ? 'Yes' : 'Pending'}
            </div>
          )}

          <ul className="flex flex-col gap-2 text-xs">
            {d.evidence.map((e) => (
              <li
                key={e.id}
                className="rounded-lg border border-[var(--line)] px-3 py-2 bg-[var(--bg-soft)] flex justify-between"
              >
                <span>{e.label}</span>
                <span className="font-mono text-[var(--ink-3)]">{e.proof.toUpperCase()}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-3 pt-2">
            {!isSample && (
              <a
                href={`/api/p/${encodeURIComponent(token)}/data/export.zip`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)]"
              >
                <Download className="w-3.5 h-3.5" /> Export All Data (ZIP)
              </a>
            )}
            <button
              type="button"
              disabled={Boolean(d.consent.withdrawn_at) || delMut.isPending || isSample}
              onClick={() => delMut.mutate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--high)]/45 text-xs text-[var(--high)] disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />{' '}
              {d.consent.withdrawn_at
                ? 'Erasure scheduled (within 24h)'
                : 'Withdraw Consent & Delete within 24h'}
            </button>
          </div>
        </div>
      </Panel>
    </div>
  )
}
