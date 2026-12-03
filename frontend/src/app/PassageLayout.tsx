import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { AnimatedOutlet, ThemeToggle } from '@/components/ui/Motion'

export function PassageLayout() {
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_80%,transparent)] backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link to="/" className="group inline-flex items-center gap-2.5">
            <span className="transition-transform duration-500 group-hover:rotate-[200deg]">
              <Pearl size={22} />
            </span>
            <span className="font-serif text-[22px] leading-none text-[var(--ink)]">Aphrodite</span>
            <span className="aph-chip !py-0.5 !text-[11px]">Passage</span>
          </Link>

          <div className="flex items-center gap-2">
            <Link to="/seal" className="aph-btn ghost !px-3 !py-2 !text-[13px]">
              <ShieldCheck size={15} /> Seal Check
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-3xl w-full mx-auto px-4 py-10">
        <AnimatedOutlet />
      </main>

      <footer className="max-w-3xl w-full mx-auto px-4 pb-10 text-center text-[12px] text-[var(--ink-3)]">
        Real employers never ask for money for interviews, training, equipment or offers.
      </footer>
    </div>
  )
}
