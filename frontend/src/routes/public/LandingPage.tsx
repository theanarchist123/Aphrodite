import { Fragment, useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Clock3,
  Eye,
  FileSignature,
  Fingerprint,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
  UserRoundCheck,
  Users,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Link, useNavigate } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { ProofGlyph } from '@/components/studio/ProofGlyph'
import { EASE_OUT, Reveal, ThemeToggle } from '@/components/ui/Motion'
import { useStudioAuth } from '@/lib/studio-auth'
import type { ProofState } from '@/lib/studio-types'

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const PROOFS = [
  {
    key: 'presence',
    name: 'Presence',
    icon: Mic,
    question: 'Is a live person here, right now?',
    body: 'A random phrase read aloud and a guided head turn, checked by synthetic-media sensors. A recording made yesterday cannot pass.',
    evidence: ['Unguessable spoken phrase', 'Guided head turn', 'Deepfake and voice-clone sensors'],
  },
  {
    key: 'identity',
    name: 'Identity',
    icon: Fingerprint,
    question: 'Is it the same person all the way through?',
    body: 'An Aadhaar or PAN anchor, masked in memory, then face and voice matched at every round. Repeats across other applications are caught too.',
    evidence: ['ID photo matched to a live selfie', 'Face and voice matched each round', 'Same-person search across cases'],
  },
  {
    key: 'ability',
    name: 'Ability',
    icon: Sparkles,
    question: 'Can they back up what the résumé claims?',
    body: 'Résumé claims become interview questions with three rungs of depth. Interviewers rate independently, and ratings stay sealed.',
    evidence: ['Claim Map from the résumé', 'Three-rung Depth Ladder', 'Sealed, independent ratings'],
  },
  {
    key: 'handover',
    name: 'Handover',
    icon: UserRoundCheck,
    question: 'Is the person joining the person you hired?',
    body: 'On joining day, a short capture is checked against the anchor kept in the Day One Capsule. Then the data is deleted on schedule.',
    evidence: ['Day One capture', 'Match against the anchor', 'In-person fallback'],
  },
] as const

const GAPS = [
  'Proxy interviews',
  'Day-one swaps',
  'Fake recruiters',
  'Forged offer letters',
  'Deepfake video',
  'Cloned voices',
  'Borrowed identities',
  'Résumé inflation',
]

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function SpotCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`)
    e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`)
  }
  return (
    <div onMouseMove={onMove} className={`aph-panel aph-spot aph-lift ${className}`}>
      {children}
    </div>
  )
}

function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: ReactNode; sub?: string }) {
  return (
    <Reveal className="max-w-2xl">
      <div className="eyebrow mb-4">{eyebrow}</div>
      <h2 className="font-serif text-[clamp(36px,4.6vw,60px)] leading-[1.02] text-[var(--ink)]">{title}</h2>
      {sub && <p className="mt-5 text-[16px] leading-relaxed text-[var(--ink-2)]">{sub}</p>}
    </Reveal>
  )
}

/** Headline words rise in one after another. */
function RiseWords({ text, className = '', wordClassName = '', delay = 0 }: { text: string; className?: string; wordClassName?: string; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <span className={className}>
      {text.split(' ').map((w, i) => (
        <Fragment key={`${w}-${i}`}>
        {i > 0 && ' '}
        <motion.span
          className={`inline-block ${wordClassName}`}
          initial={reduce ? false : { opacity: 0, y: '0.5em', filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.8, delay: delay + i * 0.08, ease: EASE_OUT }}
        >
          {w}
        </motion.span>
        </Fragment>
      ))}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Hero demo: a living candidate card                                  */
/* ------------------------------------------------------------------ */

const DEMO_STEPS: Array<{ states: [ProofState, ProofState, ProofState, ProofState]; note: string }> = [
  { states: ['open', 'open', 'open', 'open'], note: 'Invitation signed and opened' },
  { states: ['proven', 'open', 'open', 'open'], note: 'Presence proven in the Proof Room' },
  { states: ['proven', 'proven', 'open', 'open'], note: 'ID anchor masked and matched' },
  { states: ['proven', 'in_doubt', 'open', 'open'], note: 'Round 2: the voice match is weak' },
  { states: ['proven', 'resolved', 'open', 'open'], note: 'Live call done. The crack heals in gold' },
  { states: ['proven', 'resolved', 'proven', 'open'], note: 'Sealed ratings revealed together' },
  { states: ['proven', 'resolved', 'proven', 'proven'], note: 'Day One: the right person joined' },
]

function HeroDemo() {
  const reduce = useReducedMotion()
  const [step, setStep] = useState(reduce ? DEMO_STEPS.length - 1 : 0)

  useEffect(() => {
    if (reduce) return
    const t = setInterval(() => setStep((s) => (s + 1) % (DEMO_STEPS.length + 1)), 1700)
    return () => clearInterval(t)
  }, [reduce])

  const current = DEMO_STEPS[Math.min(step, DEMO_STEPS.length - 1)]!
  const doubt = current.states[1] === 'in_doubt'
  const resolved = current.states[1] === 'resolved'
  const done = step >= DEMO_STEPS.length - 1

  return (
    <div className="relative mx-auto w-full max-w-[520px] [perspective:1400px]">
      {/* glow */}
      <div className="absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(closest-side,var(--accent-soft),transparent)] blur-2xl" />

      <motion.div
        initial={reduce ? false : { opacity: 0, rotateX: 12, rotateY: -14, y: 40 }}
        animate={{ opacity: 1, rotateX: 6, rotateY: -8, y: 0 }}
        whileHover={{ rotateX: 0, rotateY: 0 }}
        transition={{ duration: 1.1, ease: EASE_OUT }}
        className="aph-panel !p-0 overflow-hidden !rounded-[26px] !shadow-[var(--shadow-lg)]"
      >
        {/* window chrome */}
        <div className="flex items-center gap-1.5 px-4 py-3 border-b border-[var(--line)] bg-[var(--panel-2)]">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--line-2)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--line-2)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--line-2)]" />
          <span className="ml-3 font-mono text-[11px] text-[var(--ink-3)]">studio / cases / CASE-0102</span>
        </div>

        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full [background:var(--nacre)] text-[var(--on-nacre)] inline-flex items-center justify-center font-semibold">
                AM
              </div>
              <div>
                <div className="font-serif text-[28px] leading-none">Arjun Menon</div>
                <div className="mt-1.5 text-[12.5px] text-[var(--ink-3)]">Backend Engineer · CASE-0102</div>
              </div>
            </div>
            <span className={`aph-chip ${done ? '!text-[var(--low)]' : ''}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${done ? 'bg-[var(--low)]' : 'bg-[var(--accent)] aph-live'}`} />
              {done ? 'Joined' : 'In progress'}
            </span>
          </div>

          <div className="mt-6 grid grid-cols-4 gap-2.5">
            {PROOFS.map((p, i) => {
              const st = current.states[i]!
              return (
                <div
                  key={p.key}
                  className={`relative rounded-2xl border px-3 py-3.5 flex flex-col items-center gap-2.5 transition-colors duration-500 ${
                    st === 'in_doubt'
                      ? 'border-[color-mix(in_srgb,var(--med)_50%,transparent)] bg-[color-mix(in_srgb,var(--med)_8%,transparent)]'
                      : st === 'resolved'
                        ? 'border-[color-mix(in_srgb,var(--seam)_55%,transparent)] bg-[color-mix(in_srgb,var(--seam)_8%,transparent)]'
                        : 'border-[var(--line)] bg-[var(--panel-2)]'
                  }`}
                >
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={st}
                      initial={{ scale: 0.3, opacity: 0, rotate: -30 }}
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      exit={{ scale: 0.3, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 18 }}
                    >
                      <ProofGlyph state={st} size={26} title={p.name} />
                    </motion.span>
                  </AnimatePresence>
                  <span className="text-[11.5px] font-medium text-[var(--ink-2)]">{p.name}</span>
                </div>
              )
            })}
          </div>

          {/* progress line */}
          <div className="mt-5 h-1 rounded-full bg-[var(--panel-3)] overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-2))]"
              animate={{ width: `${(Math.min(step, DEMO_STEPS.length - 1) / (DEMO_STEPS.length - 1)) * 100}%` }}
              transition={{ duration: 0.8, ease: EASE_OUT }}
            />
          </div>

          <div className="mt-4 h-6 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.note}
                initial={{ y: 16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -16, opacity: 0 }}
                transition={{ duration: 0.35, ease: EASE_OUT }}
                className="text-[13px] text-[var(--ink-2)] flex items-center gap-2"
              >
                <Check size={14} className="text-[var(--accent)]" /> {current.note}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* floating toasts */}
      <AnimatePresence>
        {doubt && (
          <motion.div
            key="doubt"
            initial={{ opacity: 0, x: 30, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, scale: 0.95 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="absolute -right-4 sm:-right-10 top-[44%] w-60 aph-panel !p-4 !rounded-2xl !shadow-[var(--shadow-lg)]"
          >
            <div className="flex items-center gap-2 text-[12.5px] font-medium">
              <ProofGlyph state="in_doubt" size={16} /> One more check needed
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--ink-3)] leading-snug">
              The voice in Round 2 was hard to match. Choose a re-record, a live call or an explanation.
            </p>
          </motion.div>
        )}
        {resolved && step === 4 && (
          <motion.div
            key="resolved"
            initial={{ opacity: 0, x: 30, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 20, scale: 0.95 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
            className="absolute -right-4 sm:-right-10 top-[44%] w-60 aph-panel !p-4 !rounded-2xl !shadow-[var(--shadow-lg)]"
          >
            <div className="flex items-center gap-2 text-[12.5px] font-medium">
              <ProofGlyph state="resolved" size={16} /> Resolved by Priya
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--ink-3)] leading-snug">
              A cleared doubt never counts against the candidate.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.9, ease: EASE_OUT }}
        className="absolute -left-4 sm:-left-12 -bottom-8 aph-panel !p-3.5 !pr-5 !rounded-2xl !shadow-[var(--shadow-lg)] flex items-center gap-3 [animation:aph-float_6s_ease-in-out_infinite]"
      >
        <span className="h-9 w-9 rounded-xl bg-[color-mix(in_srgb,var(--low)_14%,transparent)] text-[var(--low)] inline-flex items-center justify-center">
          <BadgeCheck size={18} />
        </span>
        <div>
          <div className="text-[12.5px] font-medium">Signed offer verified</div>
          <div className="font-mono text-[11px] text-[var(--ink-3)]">NW7K-4QPM-2XRA · northwind.dev</div>
        </div>
      </motion.div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Four proofs: interactive tabs                                       */
/* ------------------------------------------------------------------ */

function ProofTabs() {
  const [active, setActive] = useState(0)
  const p = PROOFS[active]!
  const Icon = p.icon
  return (
    <div className="grid lg:grid-cols-[280px_1fr] gap-5">
      <div className="flex lg:flex-col gap-1.5 overflow-x-auto" role="tablist" aria-label="Four proofs">
        {PROOFS.map((item, i) => {
          const on = i === active
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setActive(i)}
              onMouseEnter={() => setActive(i)}
              className={`relative text-left rounded-2xl px-4 py-3.5 min-w-[150px] ${on ? '' : 'hover:bg-[var(--panel)]/60'}`}
            >
              {on && (
                <motion.span
                  layoutId="proof-tab"
                  className="absolute inset-0 rounded-2xl bg-[var(--panel)] border border-[var(--line-2)] shadow-[var(--shadow-md)]"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                />
              )}
              <span className="relative flex items-center gap-3">
                <span className="font-mono text-[11px] text-[var(--ink-3)]">0{i + 1}</span>
                <span className={`font-serif text-[24px] leading-none ${on ? 'text-[var(--ink)]' : 'text-[var(--ink-3)]'}`}>
                  {item.name}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="aph-panel !p-0 overflow-hidden min-h-[320px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={p.key}
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
            transition={{ duration: 0.4, ease: EASE_OUT }}
            className="grid md:grid-cols-[1.2fr_1fr] h-full"
          >
            <div className="p-8 flex flex-col gap-4">
              <span className="h-11 w-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center">
                <Icon size={20} />
              </span>
              <h3 className="font-serif text-[34px] leading-[1.05]">{p.question}</h3>
              <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">{p.body}</p>
            </div>
            <div className="p-8 bg-[var(--panel-2)] border-t md:border-t-0 md:border-l border-[var(--line)] flex flex-col justify-center gap-3">
              <div className="eyebrow mb-1">Evidence</div>
              {p.evidence.map((e, i) => (
                <motion.div
                  key={e}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 + i * 0.08, duration: 0.4, ease: EASE_OUT }}
                  className="flex items-center gap-3 rounded-xl bg-[var(--panel)] border border-[var(--line)] px-4 py-3 text-[13.5px] shadow-[var(--shadow-sm)]"
                >
                  <ProofGlyph state="proven" size={16} /> {e}
                </motion.div>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Kintsugi: a doubt is not a verdict                                  */
/* ------------------------------------------------------------------ */

function KintsugiPearl() {
  const reduce = useReducedMotion()
  const crack = 'M 86 18 L 104 70 L 82 104 L 116 182'
  return (
    <motion.svg
      viewBox="0 0 200 200"
      className="w-full max-w-[300px] drop-shadow-[0_30px_50px_rgba(84,66,216,0.25)]"
      initial="hidden"
      whileInView="shown"
      viewport={{ once: true, margin: '-80px' }}
    >
      <defs>
        <radialGradient id="kp-shine" cx="0.34" cy="0.28" r="0.75">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#1E143C" stopOpacity="0.3" />
        </radialGradient>
        <linearGradient id="kp-nacre" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC9DC" />
          <stop offset="0.35" stopColor="#CBB4FF" />
          <stop offset="0.7" stopColor="#A8DEFF" />
          <stop offset="1" stopColor="#BFF5DE" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="84" fill="url(#kp-nacre)" />
      <circle cx="100" cy="100" r="84" fill="url(#kp-shine)" />
      <motion.path
        d={crack}
        fill="none"
        stroke="#17132A"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        variants={{ hidden: { pathLength: 0, opacity: 1 }, shown: { pathLength: 1, opacity: 0 } }}
        transition={reduce ? { duration: 0 } : { pathLength: { duration: 0.9, delay: 0.3 }, opacity: { duration: 0.4, delay: 1.6 } }}
      />
      <motion.path
        d={crack}
        fill="none"
        stroke="var(--seam)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        variants={{ hidden: { pathLength: 0 }, shown: { pathLength: 1 } }}
        transition={reduce ? { duration: 0 } : { duration: 1.2, delay: 1.6, ease: EASE_OUT }}
      />
    </motion.svg>
  )
}

const KINTSUGI_STEPS = [
  { title: 'A sensor raises a doubt', body: 'A weak voice match opens a doubt. Nobody is rejected, and nobody gets an AI score.' },
  { title: 'The candidate gets a fair way out', body: 'They see the reason in plain words and pick: re-record, a short live call, or an explanation.' },
  { title: 'A person reviews it', body: 'Resolved, dismissed as a sensor error, or honestly marked unresolved, always with a written reason.' },
  { title: 'The crack heals in gold', body: 'A cleared doubt is shown as a gold seam. It never counts against the candidate.' },
]

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function LandingPage() {
  const { enterSampleMode } = useStudioAuth()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const trySample = () => {
    enterSampleMode()
    navigate('/studio')
  }

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip">
      {/* Nav */}
      <header className="sticky top-0 z-40 pt-3">
        <div className="wrap">
          <motion.div
            initial={reduce ? false : { y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.6, ease: EASE_OUT }}
            className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--line)] bg-[color-mix(in_srgb,var(--panel)_75%,transparent)] backdrop-blur-xl shadow-[var(--shadow-md)] pl-4 pr-2 py-2"
          >
            <Link to="/" className="group inline-flex items-center gap-2.5">
              <span className="transition-transform duration-700 group-hover:rotate-[220deg]">
                <Pearl size={24} />
              </span>
              <span className="font-serif text-[24px] leading-none">Aphrodite</span>
            </Link>
            <nav className="hidden md:flex items-center gap-1 text-[13.5px] text-[var(--ink-2)]">
              <a href="#proofs" className="px-3 py-2 rounded-xl hover:text-[var(--ink)] hover:bg-[var(--panel-2)]">Four proofs</a>
              <a href="#doubts" className="px-3 py-2 rounded-xl hover:text-[var(--ink)] hover:bg-[var(--panel-2)]">Doubts</a>
              <a href="#both-ways" className="px-3 py-2 rounded-xl hover:text-[var(--ink)] hover:bg-[var(--panel-2)]">For candidates</a>
              <Link to="/seal" className="px-3 py-2 rounded-xl hover:text-[var(--ink)] hover:bg-[var(--panel-2)]">Seal Check</Link>
              <Link to="/lab" className="px-3 py-2 rounded-xl hover:text-[var(--ink)] hover:bg-[var(--panel-2)]">Detection Lab</Link>
            </nav>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Link to="/studio/signin" className="aph-btn ghost hidden sm:inline-flex !py-2">
                Sign in
              </Link>
              <button type="button" onClick={trySample} className="aph-btn primary !py-2">
                Try the demo
              </button>
            </div>
          </motion.div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="wrap pt-16 pb-24 lg:pt-24 grid lg:grid-cols-[1.05fr_1fr] gap-16 items-center">
          <div>
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE_OUT }}
              className="aph-chip !px-3 !py-1.5 !text-[12.5px] !bg-[var(--panel)] shadow-[var(--shadow-sm)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] aph-live" />
              Proof-based remote hiring
            </motion.div>

            <h1 className="mt-7 font-serif text-[clamp(48px,6.3vw,94px)] leading-[0.95] tracking-[-0.03em] text-[var(--ink)]">
              <RiseWords text="Hire the person" delay={0.1} />
              <br />
              <RiseWords text="you interviewed." delay={0.35} className="italic" wordClassName="nacre-text pr-[0.06em]" />
            </h1>

            <motion.p
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.7, ease: EASE_OUT }}
              className="mt-7 max-w-xl text-[17px] leading-relaxed text-[var(--ink-2)]"
            >
              Aphrodite proves presence, identity and ability at every step of remote hiring, from the
              first invitation to joining day. Sensors raise doubts. People make every decision.
            </motion.p>

            <motion.div
              initial={reduce ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.85, ease: EASE_OUT }}
              className="mt-9 flex flex-wrap items-center gap-3"
            >
              <button type="button" onClick={trySample} className="aph-btn primary group !px-6 !py-3.5 !text-[15px] !rounded-2xl">
                Explore the live demo
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
              </button>
              <Link to="/seal" className="aph-btn !px-6 !py-3.5 !text-[15px] !rounded-2xl">
                <ShieldCheck size={16} /> Verify an invitation
              </Link>
            </motion.div>

            <motion.div
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1, delay: 1.1 }}
              className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-[13px] text-[var(--ink-3)]"
            >
              <span className="inline-flex items-center gap-2"><FileSignature size={15} /> Ed25519-signed offers</span>
              <span className="inline-flex items-center gap-2"><Clock3 size={15} /> Deleted 30 days after close</span>
              <span className="inline-flex items-center gap-2"><Users size={15} /> People decide, always</span>
            </motion.div>
          </div>

          <HeroDemo />
        </section>

        {/* Marquee */}
        <section className="border-y border-[var(--line)] bg-[color-mix(in_srgb,var(--panel)_50%,transparent)] py-6">
          <div className="wrap flex flex-col md:flex-row md:items-center gap-4">
            <span className="eyebrow shrink-0 md:w-64 whitespace-nowrap">The trust gap in remote hiring</span>
            <div className="aph-marquee flex-1">
              <div className="aph-marquee-track">
                {[...GAPS, ...GAPS].map((g, i) => (
                  <span key={i} className="flex items-center gap-6 pr-6 font-serif text-[26px] italic text-[var(--ink-2)] whitespace-nowrap">
                    {g} <span className="h-1.5 w-1.5 rounded-full bg-[var(--line-2)]" />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Four proofs */}
        <section id="proofs" className="wrap py-28 flex flex-col gap-14 scroll-mt-24">
          <SectionHead
            eyebrow="01 · The four proofs"
            title={<>Four proofs. <span className="italic text-[var(--ink-3)]">One shared mark.</span></>}
            sub="Every candidate carries a row of four pearls. The employer and the candidate see the same one, so both sides always know what is proven and what is still open."
          />
          <Reveal>
            <ProofTabs />
          </Reveal>
        </section>

        {/* Kintsugi */}
        <section id="doubts" className="relative py-28 scroll-mt-24 bg-[var(--panel-2)] border-y border-[var(--line)]">
          <div className="wrap grid lg:grid-cols-[1fr_1.1fr] gap-16 items-center">
            <div className="flex flex-col gap-10">
              <SectionHead
                eyebrow="02 · Doubts, not verdicts"
                title={<>A doubt is not a <span className="italic">verdict.</span></>}
                sub="Most tools stop at a detector score. Aphrodite turns every flag into a fair, human-reviewed path, and shows a cleared doubt as gold."
              />
              <div className="flex justify-center lg:justify-start">
                <KintsugiPearl />
              </div>
            </div>
            <div className="relative flex flex-col gap-4">
              <div className="absolute left-[19px] top-6 bottom-6 w-px bg-[var(--line-2)]" />
              {KINTSUGI_STEPS.map((s, i) => (
                <Reveal key={s.title} delay={i * 0.1}>
                  <div className="relative flex gap-5 rounded-2xl p-5 hover:bg-[var(--panel)] transition-colors">
                    <span
                      className={`relative z-10 h-10 w-10 shrink-0 rounded-full border inline-flex items-center justify-center font-mono text-[12px] ${
                        i === 3
                          ? 'border-[var(--seam)] text-[var(--seam)] bg-[var(--panel)]'
                          : 'border-[var(--line-2)] text-[var(--ink-2)] bg-[var(--panel)]'
                      }`}
                    >
                      0{i + 1}
                    </span>
                    <div>
                      <h3 className="font-serif text-[26px] leading-tight">{s.title}</h3>
                      <p className="mt-1.5 text-[14.5px] leading-relaxed text-[var(--ink-2)]">{s.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Both ways */}
        <section id="both-ways" className="wrap py-28 flex flex-col gap-14 scroll-mt-24">
          <SectionHead
            eyebrow="03 · Proof runs both ways"
            title={<>Built for the team <span className="italic text-[var(--ink-3)]">and</span> the candidate.</>}
          />
          <div className="grid md:grid-cols-2 gap-5">
            <Reveal>
              <SpotCard className="!p-8 h-full">
                <div className="flex items-center justify-between">
                  <span className="aph-chip">Studio · for hiring teams</span>
                  <Users size={18} className="text-[var(--ink-3)]" />
                </div>
                <h3 className="mt-6 font-serif text-[36px] leading-[1.05]">Decide with evidence, not with a score.</h3>
                <ul className="mt-6 flex flex-col gap-3 text-[14.5px] text-[var(--ink-2)]">
                  {[
                    'Proof Recipes with a visible candidate time budget',
                    'Résumé claims turned into deep interview questions',
                    'Sealed ratings revealed together in the Decision Room',
                    'A Doubt Desk that grades every sensor on its record',
                  ].map((t) => (
                    <li key={t} className="flex gap-3"><Check size={17} className="mt-0.5 shrink-0 text-[var(--accent)]" /> {t}</li>
                  ))}
                </ul>
              </SpotCard>
            </Reveal>
            <Reveal delay={0.1}>
              <SpotCard className="!p-8 h-full">
                <div className="flex items-center justify-between">
                  <span className="aph-chip">Passage · for candidates</span>
                  <Eye size={18} className="text-[var(--ink-3)]" />
                </div>
                <h3 className="mt-6 font-serif text-[36px] leading-[1.05]">See everything. Verify the employer first.</h3>
                <ul className="mt-6 flex flex-col gap-3 text-[14.5px] text-[var(--ink-2)]">
                  {[
                    'Check the employer’s signed seal before sharing anything',
                    'Aadhaar digits blacked out in memory, before saving',
                    'Three fair doors to clear any doubt',
                    'Download your data, or ask for deletion within 24 hours',
                  ].map((t) => (
                    <li key={t} className="flex gap-3"><Check size={17} className="mt-0.5 shrink-0 text-[var(--accent)]" /> {t}</li>
                  ))}
                </ul>
              </SpotCard>
            </Reveal>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { icon: ShieldCheck, t: 'Sensors never decide', b: 'Detectors open doubts. Only a person can reject or hire.' },
              { icon: Lock, t: 'Sealed ratings', b: 'Nobody sees another interviewer’s score until the reveal.' },
              { icon: Clock3, t: 'Delete by default', b: 'Personal data is erased 30 days after a case closes.' },
              { icon: FileSignature, t: 'Signed seals', b: 'Invitations and offers anyone can verify, with no personal data inside.' },
            ].map((f, i) => (
              <Reveal key={f.t} delay={i * 0.06}>
                <SpotCard className="h-full">
                  <span className="h-10 w-10 rounded-xl bg-[var(--panel-2)] border border-[var(--line)] inline-flex items-center justify-center text-[var(--accent)]">
                    <f.icon size={18} />
                  </span>
                  <h4 className="mt-5 text-[15px] font-semibold">{f.t}</h4>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]">{f.b}</p>
                </SpotCard>
              </Reveal>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="wrap pb-28">
          <Reveal>
            <div className="relative overflow-hidden rounded-[32px] bg-[var(--btn)] text-[var(--on-btn)] px-8 py-16 sm:px-16 shadow-[var(--shadow-lg)]">
              <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full [background:var(--nacre)] opacity-40 blur-3xl" />
              <div className="relative max-w-2xl">
                <h2 className="font-serif text-[clamp(40px,5vw,68px)] leading-[1]">
                  See a whole hire, <span className="italic">start to finish.</span>
                </h2>
                <p className="mt-5 text-[16px] opacity-70 max-w-lg">
                  Open the Northwind Labs sample workspace: eight candidates, real doubts, a sealed reveal
                  and a Day One gate. No sign-up needed.
                </p>
                <button
                  type="button"
                  onClick={trySample}
                  className="group mt-9 inline-flex items-center gap-2 rounded-2xl bg-[var(--on-btn)] text-[var(--btn)] px-6 py-3.5 text-[15px] font-semibold hover:scale-[1.03] active:scale-95"
                >
                  Open the demo <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
                </button>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-[var(--line)]">
        <div className="wrap py-10 flex flex-wrap items-center justify-between gap-6 text-[13px] text-[var(--ink-3)]">
          <div className="flex items-center gap-2.5">
            <Pearl size={18} />
            <span>Aphrodite · Sensors raise doubts. People make decisions.</span>
          </div>
          <div className="flex gap-6">
            <Link to="/seal" className="aph-link !text-[var(--ink-3)] hover:!text-[var(--ink)]">Seal Check</Link>
            <Link to="/charter/ws_northwind" className="aph-link !text-[var(--ink-3)] hover:!text-[var(--ink)]">Sample charter</Link>
            <Link to="/lab" className="aph-link !text-[var(--ink-3)] hover:!text-[var(--ink)]">Detection Lab</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
