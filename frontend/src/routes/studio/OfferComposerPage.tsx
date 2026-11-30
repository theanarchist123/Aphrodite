import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileSignature, XOctagon } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { PressedSeal } from '@/components/studio/PressedSeal'
import { Panel } from '@/components/ui/Panel'
import {
  createSignedOffer,
  fetchDecisionRoom,
  withdrawOffer,
} from '@/lib/studio-api'

export function OfferComposerPage() {
  const { id = '' } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const isSample = id.startsWith('case_')

  const query = useQuery({
    queryKey: ['decision-room', id],
    queryFn: () => fetchDecisionRoom(id),
    enabled: Boolean(id) && !isSample,
  })

  const defaultJoin = useMemo(() => {
    const d = new Date(Date.now() + 21 * 86400 * 1000)
    return d.toISOString().slice(0, 10)
  }, [])

  const [compensation, setCompensation] = useState('INR 36 LPA')
  const [joiningDate, setJoiningDate] = useState(defaultJoin)
  const [bodyText, setBodyText] = useState(
    'We are delighted to extend a formal full-time offer with Northwind Labs. This offer letter carries an Ed25519 cryptographic seal verifiable by you on Aphrodite Seal Check.',
  )
  const [tamperCheck, setTamperCheck] = useState('')

  const offer = query.data?.offer ?? null
  const isTampered = offer ? tamperCheck !== '' && tamperCheck !== offer.body_text : false

  const signMut = useMutation({
    mutationFn: () =>
      createSignedOffer(id, {
        compensation: compensation.trim(),
        joining_date: joiningDate,
        body_text: bodyText.trim(),
      }),
    onSuccess: (res) => {
      setTamperCheck(bodyText.trim())
      void res
      void qc.invalidateQueries({ queryKey: ['decision-room', id] })
    },
  })

  const withdrawMut = useMutation({
    mutationFn: () => withdrawOffer(offer!.id, 'Withdrawn by hiring team'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['decision-room', id] }),
  })

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Offer Composer · The Signed Letter
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">
            {query.data?.case.candidate_name ?? 'Offer Letter'}
          </h1>
        </div>
        <Link
          to={`/studio/cases/${encodeURIComponent(id)}/decide`}
          className="px-3 py-1.5 rounded-lg border border-[var(--line)] text-xs text-[var(--ink-2)]"
        >
          ← Decision Room
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <Panel title="Official Offer Letter" note="Max joining horizon: 120 days from signature">
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
                  COMPENSATION
                  <input
                    type="text"
                    value={offer ? offer.compensation : compensation}
                    disabled={Boolean(offer)}
                    onChange={(e) => setCompensation(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] text-[var(--ink)]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
                  JOINING DATE (≤ 120 DAYS)
                  <input
                    type="date"
                    value={offer ? offer.joining_date : joiningDate}
                    disabled={Boolean(offer)}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] text-[var(--ink)]"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
                LETTER TERMS
                <textarea
                  rows={6}
                  value={offer ? (tamperCheck || offer.body_text) : bodyText}
                  onChange={(e) =>
                    offer ? setTamperCheck(e.target.value) : setBodyText(e.target.value)
                  }
                  className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] p-3 text-sm font-serif text-[var(--ink)]"
                />
              </label>

              {signMut.isError && <p className="text-xs text-[var(--high)]">{signMut.error.message}</p>}

              {!offer ? (
                <button
                  type="button"
                  disabled={signMut.isPending || isSample}
                  onClick={() => signMut.mutate()}
                  className="self-start inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium disabled:opacity-40"
                >
                  <FileSignature className="w-4 h-4" /> Sign & Press Seal
                </button>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <a
                    href={`/api/cases/${encodeURIComponent(id)}/offer/pdf`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--line)] text-xs text-[var(--ink)]"
                  >
                    <Download className="w-3.5 h-3.5" /> Download Signed PDF
                  </a>
                  {offer.seal_status === 'active' && (
                    <button
                      type="button"
                      disabled={withdrawMut.isPending}
                      onClick={() => withdrawMut.mutate()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--high)]/45 text-xs text-[var(--high)]"
                    >
                      <XOctagon className="w-3.5 h-3.5" /> Withdraw Offer & Seal
                    </button>
                  )}
                </div>
              )}
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-4">
          {offer ? (
            <PressedSeal
              seal={{
                valid: offer.seal_status === 'active' && !isTampered,
                status: isTampered
                  ? 'invalid'
                  : (offer.seal_status as 'active' | 'withdrawn' | 'invalid'),
                code: offer.seal_code,
                workspace_name: 'Signed Offer Seal',
                document_type: 'offer',
                reason: isTampered
                  ? 'Letter modified after signing — cryptographic hash mismatch!'
                  : undefined,
              }}
            />
          ) : (
            <Panel title="Cryptographic Seal Preview">
              <p className="text-xs text-[var(--ink-2)]">
                Signing stamps a permanent Ed25519 seal code + SHA-256 document hash so the
                candidate can verify this letter anytime at <code>/seal</code>.
              </p>
            </Panel>
          )}
        </div>
      </div>
    </div>
  )
}
