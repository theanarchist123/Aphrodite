import { useState } from 'react'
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
        <h1 className="font-display text-3xl text-[var(--ink)]">Three Doors to Clarify</h1>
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
              className="text-xs text-[var(--accent)] underline"
            >
              ← Return to Path of Pearls
            </Link>
          </div>
        </Panel>
      ) : (
        <Panel title="Choose whichever route works best for you">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
            <button
              type="button"
              onClick={() => setDoor('rerecord_presence')}
              className={`rounded-xl border p-4 text-left flex flex-col gap-2 transition ${
                door === 'rerecord_presence'
                  ? 'border-[var(--seam)] bg-[var(--seam)]/15'
                  : 'border-[var(--line)] bg-[var(--bg-soft)]'
              }`}
            >
              <Video className="w-5 h-5 text-[var(--seam)]" />
              <div className="font-medium text-sm text-[var(--ink)]">Door 1 · Record again</div>
              <p className="text-xs text-[var(--ink-3)]">
                Upload a clearer 15-second clip in quiet lighting.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDoor('live_call')}
              className={`rounded-xl border p-4 text-left flex flex-col gap-2 transition ${
                door === 'live_call'
                  ? 'border-[var(--seam)] bg-[var(--seam)]/15'
                  : 'border-[var(--line)] bg-[var(--bg-soft)]'
              }`}
            >
              <PhoneCall className="w-5 h-5 text-[var(--seam)]" />
              <div className="font-medium text-sm text-[var(--ink)]">Door 2 · Quick live call</div>
              <p className="text-xs text-[var(--ink-3)]">
                Speak briefly with a recruiter or team member to confirm directly.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDoor('explanation')}
              className={`rounded-xl border p-4 text-left flex flex-col gap-2 transition ${
                door === 'explanation'
                  ? 'border-[var(--seam)] bg-[var(--seam)]/15'
                  : 'border-[var(--line)] bg-[var(--bg-soft)]'
              }`}
            >
              <MessageSquare className="w-5 h-5 text-[var(--seam)]" />
              <div className="font-medium text-sm text-[var(--ink)]">Door 3 · Ask human review</div>
              <p className="text-xs text-[var(--ink-3)]">
                Leave a short note explaining context (illness, mic swap, lighting).
              </p>
            </button>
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
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg-deep)] p-3 text-xs text-[var(--ink)] mb-4"
          />

          <button
            type="button"
            disabled={respondMut.isPending}
            onClick={() => respondMut.mutate()}
            className="px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg-deep)] text-xs font-medium"
          >
            {respondMut.isPending ? 'Sending response…' : 'Send Response →'}
          </button>
        </Panel>
      )}
    </div>
  )
}
