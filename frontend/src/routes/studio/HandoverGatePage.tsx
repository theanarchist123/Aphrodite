import { useState } from 'react'
import { motion } from 'motion/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DoorClosed, DoorOpen, Upload } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { fetchDecisionRoom, verifyDayOneGate } from '@/lib/studio-api'

export function HandoverGatePage() {
  const { id = '' } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const isSample = id.startsWith('case_')

  const query = useQuery({
    queryKey: ['decision-room', id],
    queryFn: () => fetchDecisionRoom(id),
    enabled: Boolean(id) && !isSample,
  })

  const [inPersonNote, setInPersonNote] = useState('')
  const [gateOutcome, setGateOutcome] = useState<{
    gate_open: boolean
    band: string
    guidance?: string
  } | null>(null)

  const gateMut = useMutation({
    mutationFn: (opts: { mode: 'camera_match' | 'in_person_verified'; file?: File; note?: string }) =>
      verifyDayOneGate(id, opts),
    onSuccess: (res) => {
      setGateOutcome(res)
      void qc.invalidateQueries({ queryKey: ['decision-room', id] })
    },
  })

  const c = query.data?.case

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
            Handover Gate · The Gate
          </p>
          <h1 className="font-display text-3xl text-[var(--ink)]">
            Day One Confirmation {c ? `· ${c.candidate_name}` : ''}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {c && <FourPearlRow proofState={c.proof_state} />}
          <Link
            to={`/studio/cases/${encodeURIComponent(id)}`}
            className="aph-btn"
          >
            ← Back to Ledger
          </Link>
        </div>
      </div>

      {/* Signature Visual: The Gate */}
      <div className="relative mx-auto w-full max-w-xl h-[200px] [perspective:900px]">
        <div className="absolute inset-0 rounded-t-[120px] rounded-b-2xl border border-[var(--line-2)] bg-[var(--panel-2)] overflow-hidden shadow-[var(--shadow-lg)]">
          <div className="absolute inset-0 flex items-center justify-center">
            <motion.div
              animate={{ scale: gateOutcome?.gate_open ? 1 : 0.7, opacity: gateOutcome?.gate_open ? 1 : 0.2 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.3 }}
              className="h-20 w-20 rounded-full [background:var(--nacre)] shadow-[0_0_60px_10px_var(--accent-soft)]"
            />
          </div>
          <motion.div
            className="absolute inset-y-0 left-0 w-1/2 border-r border-[var(--line-2)] bg-[var(--panel)] origin-left"
            animate={{ rotateY: gateOutcome?.gate_open ? -82 : 0 }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="absolute right-3 top-1/2 h-3 w-3 rounded-full bg-[var(--seam)]" />
          </motion.div>
          <motion.div
            className="absolute inset-y-0 right-0 w-1/2 border-l border-[var(--line-2)] bg-[var(--panel)] origin-right"
            animate={{ rotateY: gateOutcome?.gate_open ? 82 : 0 }}
            transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="absolute left-3 top-1/2 h-3 w-3 rounded-full bg-[var(--seam)]" />
          </motion.div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Panel title="Left Door · Day One Capsule Anchor" note="Stored face vector from hiring">
          <div className="py-6 text-center flex flex-col items-center gap-3">
            {gateOutcome?.gate_open ? (
              <DoorOpen className="w-10 h-10 text-[var(--low)]" />
            ) : (
              <DoorClosed className="w-10 h-10 text-[var(--seam)]" />
            )}
            <p className="text-xs text-[var(--ink-2)]">
              Sealed Day One Capsule contains only the masked ID reference and anchor face signal.
            </p>
          </div>
        </Panel>

        <Panel title="Right Door · Day One Check-In" note="Live check starts the 30-day close clock">
          <div className="flex flex-col gap-4">
            <label className="aph-btn self-start cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{gateMut.isPending ? 'Checking anchor…' : 'Upload Day One Check-In Photo'}</span>
              <input
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f && !isSample) gateMut.mutate({ mode: 'camera_match', file: f })
                }}
              />
            </label>

            <div className="border-t border-[var(--line)] pt-3 flex flex-col gap-2">
              <div className="text-xs font-mono text-[var(--ink-3)]">
                OR RECORD IN-PERSON ID VERIFICATION
              </div>
              <input
                type="text"
                value={inPersonNote}
                onChange={(e) => setInPersonNote(e.target.value)}
                placeholder="e.g. Checked physical ID document at reception desk"
                className="px-3.5 py-2.5 text-[14px]"
              />
              <button
                type="button"
                disabled={inPersonNote.trim().length < 4 || gateMut.isPending || isSample}
                onClick={() =>
                  gateMut.mutate({ mode: 'in_person_verified', note: inPersonNote.trim() })
                }
                className="aph-btn primary self-start"
              >
                Open Gate (In-Person Confirmed)
              </button>
            </div>
          </div>
        </Panel>
      </div>

      {gateOutcome && (
        <Panel title={gateOutcome.gate_open ? 'Gate Open · Handover Proven' : 'Doors Held Shut'}>
          {gateOutcome.gate_open ? (
            <p className="text-sm text-[var(--low)]">
              Welcome aboard! Handover proof filled cleanly and 30-day automatic cleanup clock
              started.
            </p>
          ) : (
            <p className="text-sm text-[var(--med)]">
              {gateOutcome.guidance ?? 'Confirm in person against the ID document.'} (Band:{' '}
              {gateOutcome.band})
            </p>
          )}
        </Panel>
      )}
    </div>
  )
}
