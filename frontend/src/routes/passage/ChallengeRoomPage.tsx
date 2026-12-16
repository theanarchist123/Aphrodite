import { useState } from 'react'
import { motion } from 'motion/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, MessageSquare, PhoneCall, Video } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { Panel } from '@/components/ui/Panel'
import { fetchPassageDoubt, respondToChallengeRoom } from '@/lib/studio-api'

export function ChallengeRoomPage() {
  const { token = '', id = '' } = useParams<{ token: string; id: string }>()
  const qc = useQueryClient()
  const isSample = token.startsWith('sample_')

  const query = useQuery({
    queryKey: ['passage-doubt', token, id],
    queryFn: async () => {
      if (isSample) {
        return {
          id: id || 'dbt_sample',
          case_ref: 'CASE-0102',
          role_title: 'Backend Engineer',
          proof: 'presence' as const,
          status: 'CHALLENGE_SENT' as const,
          message:
            'We noticed audio drop-out during your live phrase recording. This often happens with headset mics — pick whichever option below feels easiest.',
          allowed_challenges: ['rerecord_presence', 'live_call', 'explanation'],
          challenge: {
            id: 'chg_s',
            type: 'rerecord_presence',
            deadline: '2026-12-03T18:00:00Z',
          },
        }
      }
      return fetchPassageDoubt(token, id)
    },
    enabled: Boolean(token && id),
  })

  const [door, setDoor] = useState<'rerecord_presence' | 'live_call' | 'explanation'>('live_call')
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const respondMut = useMutation({
    mutationFn: async () => {
      if (isSample) return { status: 'RESPONDED' }
      return respondToChallengeRoom(token, id, {
        door,
        response_text: note.trim(),
        file: file ?? undefined,
      })
    },
    onSuccess: () => {
      setSubmitted(true)
      void qc.invalidateQueries({ queryKey: ['passage-doubt', token, id] })
    },
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Opening Challenge Room…
      </div>
    )
  }

  const d = query.data

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-3)]">
          Challenge Room · {d.case_ref} · {d.role_title}
        </p>
        <h1 className="font-display text-3xl text-[var(--ink)]">Complete an additional check</h1>
      </div>

      <Panel title="Why we asked for one more check">
        <p className="text-sm text-[var(--ink-2)] leading-relaxed">{d.message}</p>
        {d.challenge?.deadline && (
          <p className="text-xs font-mono text-[var(--ink-3)] mt-3">
            Suggested response window: before {new Date(d.challenge.deadline).toLocaleString()}
          </p>
        )}
      </Panel>

      {submitted || d.status === 'RESPONDED' ? (
        <Panel title="Thank you — response delivered">
          <div className="flex items-center gap-3 text-sm text-[var(--ink)]">
            <CheckCircle2 className="w-5 h-5 text-[var(--low)] shrink-0" />
            <span>
              A human reviewer at the hiring team has received your clarification and will resolve it
              promptly.
            </span>
          </div>
          <div className="mt-4">
            <Link
              to={`/p/${encodeURIComponent(token)}/journey`}
              className="aph-link text-[13px] text-[var(--accent)]"
            >
              ← Return to Application progress
            </Link>
          </div>
        </Panel>
      ) : (
        <Panel title="Choose whichever route works best for you">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {[
              { id: 'rerecord_presence', icon: Video, n: 1, title: 'Record again', body: 'Upload a clearer 15-second clip in quiet lighting.', time: 'About 3 minutes' },
              { id: 'live_call', icon: PhoneCall, n: 2, title: 'Quick live call', body: 'Speak briefly with a recruiter or team member to confirm directly.', time: 'About 5 minutes' },
              { id: 'explanation', icon: MessageSquare, n: 3, title: 'Explain in writing', body: 'Leave a short note about what happened: illness, a mic swap, poor lighting.', time: 'About 2 minutes' },
            ].map((d) => {
              const on = door === d.id
              const dim = door !== null && !on
              const Icon = d.icon
              return (
                <motion.button
                  key={d.id}
                  type="button"
                  onClick={() => setDoor(d.id as typeof door)}
                  animate={{ opacity: dim ? 0.45 : 1, scale: on ? 1.02 : dim ? 0.98 : 1 }}
                  whileHover={{ y: -4, opacity: 1 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className={`relative overflow-hidden rounded-[22px] border p-5 text-left flex flex-col gap-3 min-h-[220px] [border-radius:90px_90px_22px_22px] pt-9 items-center text-center ${
                    on
                      ? 'border-[var(--seam)] bg-[color-mix(in_srgb,var(--seam)_9%,var(--panel))] shadow-[var(--shadow-lg)]'
                      : 'border-[var(--line-2)] bg-[var(--panel)] shadow-[var(--shadow-md)]'
                  }`}
                >
                  <span className="absolute top-3 left-1/2 -translate-x-1/2 font-mono text-[11px] text-[var(--ink-3)]">{d.n}</span>
                  <span className="mt-3 h-11 w-11 rounded-full inline-flex items-center justify-center bg-[var(--panel-2)] border border-[var(--line)] text-[var(--seam)]">
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="font-serif text-[26px] leading-none">{d.title}</span>
                  <span className="text-[13px] leading-snug text-[var(--ink-3)]">{d.body}</span>
                  <span className="mt-auto aph-chip">{d.time}</span>
                </motion.button>
              )
            })}
          </div>

          {door === 'rerecord_presence' && (
            <div className="mb-4">
              <label className="text-xs font-mono text-[var(--ink-3)] block mb-2">
                Attach calmer clip (optional)
              </label>
              <input
                type="file"
                accept="video/*,audio/*,image/*"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="text-xs text-[var(--ink-2)]"
              />
            </div>
          )}

          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Share preferred times or helpful context…"
            className="w-full p-3.5 text-[14px] mb-4"
          />

          <button
            type="button"
            disabled={respondMut.isPending}
            onClick={() => respondMut.mutate()}
            className="aph-btn primary"
          >
            {respondMut.isPending ? 'Sending response…' : 'Send Response →'}
          </button>
        </Panel>
      )}
    </div>
  )
}
