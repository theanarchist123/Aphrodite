import { Link, useNavigate } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { ProofGlyph } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { useStudioAuth } from '@/lib/studio-auth'
import { useTheme } from '@/lib/theme'

const FOUR_PROOFS = [
  {
    name: 'Presence',
    state: 'proven' as const,
    question: 'Is a live person taking part, in real time?',
    detail: 'Random spoken phrase, natural head turn, and continuous synthetic-media checks.',
  },
  {
    name: 'Identity',
    state: 'resolved' as const,
    question: 'Is it the same person all the way through?',
    detail: 'Masked Aadhaar or PAN anchor matched gently across interviews. Doubts resolve fairly.',
  },
  {
    name: 'Ability',
    state: 'proven' as const,
    question: 'Can they back up the claims for this role?',
    detail: 'Approved résumé Claim Map, three-rung Depth Ladder interviews, and sealed ratings.',
  },
  {
    name: 'Handover',
    state: 'open' as const,
    question: 'Is the person joining the person hired?',
    detail: 'Day One verification against the Day One Capsule before closing and deleting all data.',
  },
]

export function LandingPage() {
  const { enterSampleMode } = useStudioAuth()
  const { theme, toggleTheme: toggle } = useTheme()
  const navigate = useNavigate()

  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean Public Header */}
      <header className="wrap py-5 flex items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <Pearl size={24} />
          <span className="font-serif text-2xl text-[var(--ink)]">Aphrodite</span>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <Link to="/seal" className="aph-btn text-xs">
            Verify an invitation
          </Link>
          <Link to="/lab" className="aph-btn text-xs">
            Detection Lab
          </Link>
          <Link to="/studio/signin" className="aph-btn primary text-xs">
            Studio Sign In
          </Link>
          <button
            type="button"
            onClick={toggle}
            className="px-3 py-1.5 rounded-full border border-[var(--line)] font-mono text-[11px] text-[var(--ink-2)]"
          >
            {theme === 'dark' ? 'Marble' : 'Abyss'}
          </button>
        </nav>
      </header>

      <main className="wrap flex-1 py-10 flex flex-col gap-12">
        {/* Hero: Headline left, "The Two Halves" signature right */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 flex flex-col gap-5">
            <div className="eyebrow">Proof-based remote hiring · Invitation to Day One</div>
            <h1 className="text-4xl sm:text-6xl font-serif text-[var(--ink)] leading-[1.06]">
              Hire the person you interviewed.
            </h1>
            <p className="text-base sm:text-lg text-[var(--ink-2)] max-w-xl">
              Aphrodite proves presence, identity and ability at every step of remote hiring, and
              gives every doubt a fair way out. Sensors raise doubts only — never automatic rejections.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  enterSampleMode()
                  navigate('/studio')
                }}
                className="aph-btn primary"
              >
                Try the sample workspace
              </button>
              <Link to="/seal" className="aph-btn">
                Verify an invitation
              </Link>
              <Link to="/lab" className="aph-btn">
                Open Detection Lab →
              </Link>
            </div>
          </div>

          {/* Signature Visual: The Two Halves */}
          <div className="lg:col-span-5">
            <Panel className="relative overflow-hidden">
              <div className="eyebrow text-center mb-3">Signature · The Two Halves</div>
              <div className="grid grid-cols-2 gap-3 items-center py-4">
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-2)] p-4 text-right flex flex-col gap-1.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent)]">
                    Employer Half
                  </div>
                  <div className="text-xs text-[var(--ink)]">Verified Domain</div>
                  <div className="text-xs text-[var(--ink-2)]">Ed25519 Signed Invite</div>
                  <div className="text-xs text-[var(--ink-2)]">Verifiable Offer Seal</div>
                </div>

                <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel-2)] p-4 text-left flex flex-col gap-1.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--low)]">
                    Candidate Half
                  </div>
                  <div className="text-xs text-[var(--ink)]">Presence & ID Anchor</div>
                  <div className="text-xs text-[var(--ink-2)]">Proven Claim Depth</div>
                  <div className="text-xs text-[var(--ink-2)]">Fair Doubt Challenge</div>
                </div>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2 border-t border-[var(--line)]">
                <Pearl size={28} />
                <span className="font-mono text-[11px] text-[var(--ink-2)]">
                  Closed together into one mutually verifiable Seal
                </span>
              </div>
            </Panel>
          </div>
        </section>

        {/* Four Proofs Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FOUR_PROOFS.map((p) => (
            <Panel key={p.name}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-serif text-xl text-[var(--ink)]">{p.name}</span>
                <ProofGlyph state={p.state} size={20} title={p.name} />
              </div>
              <div className="text-xs font-medium text-[var(--accent)] mb-1.5">{p.question}</div>
              <p className="text-xs text-[var(--ink-2)]">{p.detail}</p>
            </Panel>
          ))}
        </section>

        {/* Proof runs both ways */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Panel title="For Employers · Studio">
            <p className="text-sm text-[var(--ink-2)]">
              Define per-role Proof Recipes with a visible Candidate Burden Meter, inspect claims
              with Depth Ladders, submit sealed ratings without group anchoring, and settle doubts
              fairly in Doubt Desk.
            </p>
          </Panel>
          <Panel title="For Candidates · Passage">
            <p className="text-sm text-[var(--ink-2)]">
              Verify the hiring company's domain seal before sharing anything, see every recorded
              clip, automatically mask Aadhaar numbers before saving, resolve doubts via three fair
              doors, and track 30-day automatic deletion.
            </p>
          </Panel>
        </section>
      </main>

      <footer className="wrap py-6 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-4 text-xs font-mono text-[var(--ink-3)]">
        <span>Aphrodite · Sensors raise doubts only; humans make every hiring decision.</span>
        <div className="flex gap-4">
          <Link to="/seal" className="hover:text-[var(--ink)]">
            Seal Check
          </Link>
          <Link to="/charter/ws_northwind" className="hover:text-[var(--ink)]">
            Sample Charter
          </Link>
          <Link to="/lab" className="hover:text-[var(--ink)]">
            Detection Lab
          </Link>
        </div>
      </footer>
    </div>
  )
}
