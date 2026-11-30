import { Link, NavLink, Outlet } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { useTheme } from '@/lib/theme'

const NAV_ITEMS = [
  { to: '/lab', label: 'Analyze', end: true },
  { to: '/lab/history', label: 'History', end: false },
  { to: '/lab/observatory', label: 'Observatory', end: false },
  { to: '/lab/about', label: 'About', end: false },
  { to: '/studio', label: 'Studio →', end: false },
]

export function Layout() {
  const { theme, toggleTheme } = useTheme()

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 30, paddingBlock: 14 }}>
        <div className="wrap">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              padding: '8px 10px 8px 18px',
              border: '1px solid var(--line)',
              borderRadius: 999,
              background: 'color-mix(in srgb, var(--panel) 78%, transparent)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
              flexWrap: 'wrap',
            }}
          >
            <Link
              to="/"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                font: 'italic 500 23px/1 var(--serif)',
                letterSpacing: '0.005em',
                textDecoration: 'none',
                color: 'var(--ink)',
              }}
            >
              <Pearl />
              Aphrodite
            </Link>

            <nav
              aria-label="Main"
              style={{
                display: 'flex',
                gap: 2,
                marginInline: 'auto',
                overflowX: 'auto',
                scrollbarWidth: 'none',
              }}
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  style={({ isActive }) => ({
                    padding: '7px 15px',
                    borderRadius: 999,
                    textDecoration: 'none',
                    fontSize: 14,
                    whiteSpace: 'nowrap',
                    background: isActive ? 'var(--ink)' : 'transparent',
                    color: isActive ? 'var(--bg)' : 'var(--ink-2)',
                    fontWeight: isActive ? 600 : 400,
                  })}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <button
              type="button"
              onClick={toggleTheme}
              style={{
                border: '1px solid var(--line-2)',
                background: 'none',
                borderRadius: 999,
                padding: '7px 14px',
                fontSize: 13,
                whiteSpace: 'nowrap',
              }}
            >
              {theme === 'dark' ? 'Marble theme' : 'Abyss theme'}
            </button>
          </div>
        </div>
      </header>

      <main className="wrap" style={{ flex: 1, paddingBlock: '20px 80px', width: '100%' }}>
        <div className="mb-5 rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[var(--ink-2)]">
            <strong className="text-[var(--ink)]">Detection Lab</strong> · the sensors behind
            Aphrodite — These sensors raise doubts in Aphrodite hiring. They never decide.
          </span>
          <Link to="/" className="font-mono text-[var(--accent)] hover:underline">
            ← Aphrodite Home
          </Link>
        </div>
        <Outlet />
      </main>

      <footer style={{ borderTop: '1px solid var(--line)', paddingBlock: '22px 34px' }}>
        <div className="wrap note">
          Aphrodite Multimodal Deepfake Intelligence Platform · Scores reflect model likelihood, not certainty.
        </div>
      </footer>
    </div>
  )
}
