import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { PressedSeal } from '@/components/studio/PressedSeal'
import { Panel } from '@/components/ui/Panel'
import { acceptPassageOffer, fetchPassageOffer } from '@/lib/studio-api'
import { SAMPLE_SEAL_RESULTS } from '@/mocks/master-fixtures'

export function OfferViewPage() {
  const { token = '' } = useParams<{ token: string }>()
  const qc = useQueryClient()
  const isSample = token.startsWith('sample_')

  const query = useQuery({
    queryKey: ['passage-offer', token],
    queryFn: async () => {
      if (isSample) {
        return {
          offer: {
            id: 'off_sample',
            role_title: 'Backend Engineer',
            compensation: 'INR 36 LPA',
            joining_date: '2026-12-20',
            body_text:
              'We are delighted to offer you the Backend Engineer role at Northwind Labs. Acceptance seals your Day One Capsule schedule cleanly.',
            accepted_at: null,
            seal: SAMPLE_SEAL_RESULTS['NW7K-4QPM-2XRA']!,
          },
        }
      }
      return fetchPassageOffer(token)
    },
    enabled: Boolean(token),
  })

  const accMut = useMutation({
    mutationFn: () => acceptPassageOffer(token),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['passage-offer', token] }),
  })

  if (query.isLoading) {
    return (
      <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Loading signed offer…
      </div>
    )
  }

  const off = query.data?.offer
  if (!off) {
    return (
      <Panel title="No offer issued yet">
        <p className="text-sm text-[var(--ink-2)]">
          No signed offer has been published on your case yet. Check back on your{' '}
          <Link to={`/p/${encodeURIComponent(token)}/journey`} className="text-[var(--accent)] underline">
            Path of Pearls
          </Link>
          .
        </p>
      </Panel>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PressedSeal seal={off.seal} />

      <Panel title={`Offer · ${off.role_title}`} note={`Joining Date: ${off.joining_date}`}>
        <div className="flex flex-col gap-4">
          <div className="text-sm font-mono text-[var(--ink)]">
            Compensation: <strong>{off.compensation}</strong>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-2)] font-serif">{off.body_text}</p>

          {off.accepted_at ? (
            <div className="inline-flex items-center gap-2 text-sm text-[var(--low)]">
              <CheckCircle2 className="w-4 h-4" />
              Accepted on {new Date(off.accepted_at).toLocaleString()}
            </div>
          ) : (
            <button
              type="button"
              disabled={accMut.isPending || isSample}
              onClick={() => accMut.mutate()}
              className="self-start px-5 py-2.5 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-50"
            >
              {accMut.isPending ? 'Recording acceptance…' : 'Accept Signed Offer'}
            </button>
          )}
        </div>
      </Panel>
    </div>
  )
}
