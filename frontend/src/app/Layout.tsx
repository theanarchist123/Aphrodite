import { ArrowLeft } from 'lucide-react'
import { motion } from 'motion/react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { AnimatedOutlet, ThemeToggle } from '@/components/ui/Motion'

const NAV_ITEMS = [
  { to: '/lab', label: 'Analyze', end: true },
  { to: '/lab/history', label: 'History', end: false },
  { to: '/lab/observatory', label: 'Observatory', end: false },
  { to: '/lab/about', label: 'About', end: false },
]

export function Layout() {
  const { pathname } = useLocation()
  const isActive = (to: string, end: boolean) =>
    end ? pathname === to || pathname === '/analyze' : pathname.startsWith(to) || pathname === to.replace('/lab', '')

  return (
    <div className="aph-lab min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 py-3">
        <div className="wrap">
          <div className="flex items-center gap-4 flex-wrap rounded-2xl border border-[var(--line)] bg-[color-mix(in_srgb,var(--panel)_80%,transparent)] backdrop-blur-xl shadow-[var(--shadow-md)] pl-4 pr-2 py-2">
            <Link to="/" className="group inline-flex items-center gap-2.5">
              <span className="transition-transform duration-500 group-hover:rotate-[200deg]">
                <Pearl size={22} />
              </span>
              <span className="font-serif text-[22px] leading-none text-[var(--ink)]">Aphrodite</span>
              <span className="aph-chip !py-0.5 !text-[11px]">Detection Lab</span>
            </Link>

            <nav aria-label="Lab" className="flex gap-0.5 mx-auto overflow-x-auto">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item.to, item.end)
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={`relative px-3.5 py-2 rounded-xl text-[13.5px] whitespace-nowrap ${
                      active ? 'text-[var(--ink)] font-medium' : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="lab-nav-active"
                        className="absolute inset-0 rounded-xl bg-[var(--panel-2)] border border-[var(--line)]"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      />
                    )}
                    <span className="relative">{item.label}</span>
                  </NavLink>
                )
              })}
            </nav>

            <div className="flex items-center gap-2">
              <Link to="/studio" className="aph-btn !py-2 !px-3.5">
                Studio
              </Link>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      <main className="wrap flex-1 w-full pt-4 pb-20">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--accent-soft)] px-4 py-3 text-[13px] text-[var(--ink-2)]">
          <span>
            <strong className="font-medium text-[var(--ink)]">The sensors behind Aphrodite.</strong> In
            hiring, they raise doubts. They never decide.
          </span>
          <Link to="/" className="aph-link inline-flex items-center gap-1.5 text-[var(--accent)]">
            <ArrowLeft size={14} /> Back to Aphrodite
          </Link>
        </div>
        <AnimatedOutlet />
      </main>

      <footer className="border-t border-[var(--line)] py-6">
        <div className="wrap note">Scores are model likelihoods, not certainty. Heatmaps show model attention, not proof.</div>
      </footer>
    </div>
  )
}
