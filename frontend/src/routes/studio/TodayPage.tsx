import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarClock, CircleAlert, Gavel, Hourglass, Plus } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { FourPearlRow } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { humanize } from '@/lib/format'
import type { TodayDialItem } from '@/lib/studio-types'
import { fetchToday } from '@/lib/studio-api'
import { useStudioAuth } from '@/lib/studio-auth'
import { SAMPLE_CASES, SAMPLE_DOUBTS } from '@/mocks/master-fixtures'

export function TodayPage() {
  const { auth, sampleMode } = useStudioAuth()

  const query = useQuery({
    queryKey: ['studio-today', auth?.workspace.id, sampleMode],
    queryFn: async () => {
      if (sampleMode) {
        const docket = SAMPLE_DOUBTS.filter((d) =>
          ['RAISED', 'CHALLENGE_SENT', 'RESPONDED'].includes(d.status),
        ).map((d) => {
          const c = SAMPLE_CASES.find((cs) => cs.id === d.case_id)
          return {
            id: d.id,
            kind: (d.status === 'RESPONDED' ? 'challenge_response' : 'doubt') as
              | 'doubt'
              | 'challenge_response',
            case_id: d.case_id,
            case_ref: d.case_ref ?? 'CASE',
            candidate_name: d.candidate_name ?? 'Candidate',
            role_title: d.role_title ?? '',
            proof_state: c?.proof_state ?? {
              presence: 'open' as const,
              identity: 'in_doubt' as const,
              ability: 'open' as const,
              handover: 'open' as const,
            },
            reason: d.reason,
            deadline: d.challenge?.deadline ?? null,
            action_label: 'Open in Doubt Desk',
            action_to: '/studio/doubts',
          }
        })
        return {
          docket,
          dial: sampleDial(),
          recent_resolutions: [
            {
              id: 'aud_1',
              actor: 'priya@northwind.dev',
              action: 'doubt_resolved_kintsugi',
              target: 'CASE-0102 · Arjun Menon',
              at: '2026-11-25T11:30:00Z',
            },
          ],
          open_doubts_count: docket.length,
        }
      }
      return fetchToday()
    },
    enabled: Boolean(auth),
  })


  const data = query.data
  const dial = data?.dial ?? []
  const docket = data?.docket ?? []
  const groups = Object.values(
    docket.reduce<Record<string, { case_id: string; candidate_name: string; case_ref: string; role_title: string; proof_state: (typeof docket)[number]['proof_state']; items: typeof docket }>>((acc, item) => {
      const g = (acc[item.case_id] ??= {
        case_id: item.case_id,
        candidate_name: item.candidate_name,
        case_ref: item.case_ref,
        role_title: item.role_title,
        proof_state: item.proof_state,
        items: [],
      })
      g.items.push(item)
      return acc
    }, {}),
  )
  const NOISE = new Set(['ledger_viewed', 'user_signed_in', 'proof_room_step_completed', 'evidence_viewed'])
  const recent = (data?.recent_resolutions ?? []).filter((ev) => !NOISE.has(ev.action)).slice(0, 6)
  const firstName = (auth?.user.name || '').split(' ')[0] || 'there'
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })

  const stats = [
    { label: 'Open doubts', value: docket.filter((d) => d.kind === 'doubt').length, icon: CircleAlert, tone: 'var(--med)' },
    { label: 'Interviews today', value: dial.filter((d) => d.kind === 'interview').length, icon: CalendarClock, tone: 'var(--accent)' },
    { label: 'Proof Rooms today', value: dial.filter((d) => d.kind === 'proof_room').length, icon: Hourglass, tone: 'var(--low)' },
    { label: 'Replies to review', value: docket.filter((d) => d.kind === 'challenge_response').length, icon: Gavel, tone: 'var(--seam)' },
  ]

  return (
    <div className="wrap py-10 flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">{today}</div>
          <h1 className="mt-2">
            {greeting}, {firstName}. <span className="italic text-[var(--ink-3)]">Here’s what needs you.</span>
          </h1>
        </div>
        <Link to="/studio/roles/new" className="aph-btn primary">
          <Plus size={15} /> New role
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="aph-panel aph-lift !p-5">
            <div className="flex items-center justify-between text-[12.5px] text-[var(--ink-2)]">
              {s.label}
              <span
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center"
                style={{ color: s.tone, background: `color-mix(in srgb, ${s.tone} 12%, transparent)` }}
              >
                <s.icon size={15} />
              </span>
            </div>
            <div className="mt-3 font-serif text-[44px] leading-none">{s.value}</div>
          </div>
        ))}
      </div>

      <DayDial items={dial} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 grid grid-cols-1 2xl:grid-cols-2 gap-4 content-start items-start">
          <div className="flex items-baseline justify-between 2xl:col-span-2">
            <h2 className="font-serif text-[28px]">The Docket</h2>
            <span className="note">One card per candidate · only what needs a person</span>
          </div>
          {query.isLoading ? (
            [0, 1].map((i) => <div key={i} className="aph-skeleton h-40" />)
          ) : !docket.length ? (
            <Panel>
              <div className="py-12 text-center flex flex-col items-center gap-3">
                <div className="text-3xl font-serif">Nothing needs you right now.</div>
                <p className="text-sm text-[var(--ink-2)] max-w-md">
                  Create a role and invite candidates. Doubts, replies and Day One checks will appear here.
                </p>
                <Link to="/studio/roles" className="aph-btn mt-2">Open roles</Link>
              </div>
            </Panel>
          ) : (
            groups.map((g, i) => (
              <motion.div
                key={g.case_id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.06, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="group aph-panel aph-lift !p-5 flex flex-col gap-4 h-full">
                  <Link to={`/studio/cases/${encodeURIComponent(g.case_id)}`} className="flex items-center gap-4 no-underline text-inherit">
                    <span className="h-11 w-11 shrink-0 rounded-full bg-[var(--panel-3)] text-[13px] font-semibold inline-flex items-center justify-center">
                      {g.candidate_name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="font-serif text-[26px] leading-none capitalize">{g.candidate_name}</span>
                        <FourPearlRow proofState={g.proof_state} size={14} />
                      </div>
                      <div className="mt-1 text-[12px] text-[var(--ink-3)]">
                        <span className="font-mono">{g.case_ref}</span> · {g.role_title}
                      </div>
                    </div>
                    <span className="aph-chip shrink-0">{g.items.length} {g.items.length === 1 ? 'item' : 'items'}</span>
                  </Link>
                  <ul className="flex flex-col divide-y divide-[var(--line)] border-t border-[var(--line)]">
                    {g.items.slice(0, 3).map((item) => (
                      <li key={item.id}>
                        <Link to={item.action_to} className="group/row flex items-start gap-3 py-2.5 text-[13.5px] text-[var(--ink-2)] hover:text-[var(--ink)] no-underline">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--med)]" />
                          <span className="min-w-0 flex-1">{item.reason}</span>
                          <ArrowRight size={14} className="mt-1 shrink-0 text-[var(--accent)] opacity-0 -translate-x-1 group-hover/row:opacity-100 group-hover/row:translate-x-0 transition" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {g.items.length > 3 && (
                    <Link to="/studio/doubts" className="aph-link self-start text-[13px] text-[var(--accent)]">
                      See {g.items.length - 3} more in Doubt Desk →
                    </Link>
                  )}
                </div>
              </motion.div>
            ))
          )}
        </section>

        <section className="flex flex-col gap-3 lg:sticky lg:top-6 self-start">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-[28px]">Recently settled</h2>
          </div>
          <Panel className="!p-2">
            {!recent.length ? (
              <div className="p-4 text-[13px] text-[var(--ink-3)]">Nothing settled yet. Resolved doubts will show up here.</div>
            ) : (
              <ul className="flex flex-col">
                {recent.map((ev) => (
                  <li key={ev.id} className="flex gap-3 rounded-xl p-3 hover:bg-[var(--panel-2)] transition-colors">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--seam)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--seam)_18%,transparent)]" />
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-medium">{humanize(ev.action)}</div>
                      <div className="text-[12px] text-[var(--ink-3)] truncate">
                        {ev.target || ev.actor} · {new Date(ev.at).toLocaleDateString()}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>
      </div>
    </div>
  )
}

/* Sample schedule for today, so the dial shows how a real day looks. */
function sampleDial(): TodayDialItem[] {
  const at = (h: number, m: number) => {
    const d = new Date()
    d.setHours(h, m, 0, 0)
    return d.toISOString()
  }
  return [
    { id: 'dial_1', kind: 'proof_room', label: 'Mira · Proof Room', case_id: 'case_mira', scheduled_at: at(9, 30) },
    { id: 'dial_2', kind: 'interview', label: 'Arjun · Round 2', case_id: 'case_arjun', scheduled_at: at(11, 0) },
    { id: 'dial_3', kind: 'interview', label: 'Ananya · Final', case_id: 'case_ananya', scheduled_at: at(14, 30) },
    { id: 'dial_4', kind: 'challenge_deadline', label: 'Rohan · reply due', case_id: 'case_rohan', scheduled_at: at(17, 0) },
    { id: 'dial_5', kind: 'proof_room', label: 'Devon · Proof Room', case_id: 'case_devon', scheduled_at: at(18, 30) },
  ]
}

const DIAL_START = 8
const DIAL_END = 20
const KIND_TONE: Record<TodayDialItem['kind'], string> = {
  interview: 'var(--accent)',
  proof_room: 'var(--low)',
  challenge_deadline: 'var(--med)',
}
const KIND_LABEL: Record<TodayDialItem['kind'], string> = {
  interview: 'Interview',
  proof_room: 'Proof Room',
  challenge_deadline: 'Deadline',
}

/** The day as a gentle arc from 08:00 to 20:00, with a live "now" needle. */
function DayDial({ items }: { items: TodayDialItem[] }) {
  const W = 1000
  const H = 170
  const pad = 40
  const frac = (iso: string) => {
    const d = new Date(iso)
    return Math.min(1, Math.max(0, (d.getHours() + d.getMinutes() / 60 - DIAL_START) / (DIAL_END - DIAL_START)))
  }
  const point = (t: number) => {
    const x = pad + t * (W - pad * 2)
    const y = H - 30 - Math.sin(Math.PI * t) * (H - 70)
    return { x, y }
  }
  const path = Array.from({ length: 61 }, (_, i) => {
    const p = point(i / 60)
    return `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
  }).join(' ')
  const now = new Date()
  const nowT = Math.min(1, Math.max(0, (now.getHours() + now.getMinutes() / 60 - DIAL_START) / (DIAL_END - DIAL_START)))
  const nowP = point(nowT)

  return (
    <Panel className="!pb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-serif text-[28px]">The Day Dial</h2>
        <div className="flex items-center gap-4 text-[12px] text-[var(--ink-3)]">
          {(Object.keys(KIND_LABEL) as TodayDialItem['kind'][]).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: KIND_TONE[k] }} /> {KIND_LABEL[k]}
            </span>
          ))}
        </div>
      </div>
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto overflow-visible" role="img" aria-label="Today's schedule from 8am to 8pm">
          <defs>
            <linearGradient id="dial-done" x1="0" x2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity="0.15" />
              <stop offset="1" stopColor="var(--accent)" />
            </linearGradient>
          </defs>
          <path d={path} fill="none" stroke="var(--line-2)" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
          <motion.path
            d={path}
            fill="none"
            stroke="url(#dial-done)"
            strokeWidth="3"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: nowT }}
            transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
          />
          {[8, 11, 14, 17, 20].map((h) => {
            const p = point((h - DIAL_START) / (DIAL_END - DIAL_START))
            return (
              <text key={h} x={p.x} y={H - 4} textAnchor="middle" fontSize="12" fill="var(--ink-3)" fontFamily="var(--mono)">
                {String(h).padStart(2, '0')}:00
              </text>
            )
          })}
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }}>
            <line x1={nowP.x} y1={nowP.y - 26} x2={nowP.x} y2={nowP.y + 26} stroke="var(--ink)" strokeWidth="1.5" strokeDasharray="3 3" />
            <text x={nowP.x} y={nowP.y - 32} textAnchor="middle" fontSize="11" fill="var(--ink)" fontFamily="var(--mono)">
              now
            </text>
          </motion.g>
        </svg>
        {items.map((item, i) => {
          const t = frac(item.scheduled_at)
          const p = point(t)
          const past = t < nowT
          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.4 + i * 0.12, type: 'spring', stiffness: 300, damping: 18 }}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }}
            >
              <Link
                to={`/studio/cases/${encodeURIComponent(item.case_id)}`}
                className="group relative flex flex-col items-center"
              >
                <span
                  className={`block h-4 w-4 rounded-full border-[3px] border-[var(--panel)] shadow-[var(--shadow-md)] transition-transform group-hover:scale-125 ${past ? 'opacity-50' : ''}`}
                  style={{ background: KIND_TONE[item.kind] }}
                />
                <span className="absolute top-6 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[11.5px] shadow-[var(--shadow-sm)] opacity-80 group-hover:opacity-100 group-hover:-translate-y-0.5 transition">
                  <span className="font-mono text-[var(--ink-3)]">
                    {new Date(item.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>{' '}
                  {item.label}
                </span>
              </Link>
            </motion.div>
          )
        })}
      </div>
    </Panel>
  )
}
