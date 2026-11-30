import { Link, Outlet } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { useTheme } from '@/lib/theme'

export function PassageLayout() {
  const { theme, toggleTheme: toggle } = useTheme()

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="border-b border-[var(--line)] bg-[var(--panel)]/80 backdrop-blur">
        <div className="max-w-2xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <Pearl size={20} />
            <span className="font-serif text-lg text-[var(--ink)]">Aphrodite</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
              Passage
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/seal"
              className="font-mono text-[11px] text-[var(--ink-2)] hover:text-[var(--ink)]"
            >
              Seal Check
            </Link>
            <button
              type="button"
              onClick={toggle}
              className="font-mono text-[11px] px-2.5 py-1 rounded-full border border-[var(--line)] text-[var(--ink-2)]"
            >
              {theme === 'dark' ? 'Marble' : 'Abyss'}
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
