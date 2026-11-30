import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CalendarClock,
  Search,
  Settings,
  LogOut,
} from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { useStudioAuth } from '@/lib/studio-auth'
import { useTheme } from '@/lib/theme'
import { SAMPLE_CASES, SAMPLE_DOUBTS, SAMPLE_ROLES } from '@/mocks/master-fixtures'

const RAIL_ITEMS = [
  { to: '/studio', label: 'Today', icon: CalendarClock, end: true },
  { to: '/studio/roles', label: 'Roles', icon: Briefcase, end: false },
  { to: '/studio/doubts', label: 'Doubts', icon: AlertTriangle, end: false },
  { to: '/studio/insights', label: 'Insights', icon: BarChart3, end: false },
  { to: '/studio/settings', label: 'Settings', icon: Settings, end: false },
]

export function StudioLayout() {
  const { auth, sampleMode, loading, exitSampleMode } = useStudioAuth()
  const { theme, toggleTheme: toggle } = useTheme()
  const navigate = useNavigate()
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center font-mono text-xs text-[var(--ink-3)]">
        Checking Studio session...
      </div>
    )
  }

  if (!auth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <Pearl size={28} />
        <h1 className="text-2xl font-serif text-[var(--ink)]">Sign in to Aphrodite Studio</h1>
        <p className="text-sm text-[var(--ink-2)] max-w-md">
          Use an email magic link or launch the Northwind Labs sample workspace to explore the full
          workflow.
        </p>
        <Link to="/studio/signin" className="aph-btn primary">
          Go to Sign In
        </Link>
      </div>
    )
  }

  const openDoubtsCount = sampleMode
    ? SAMPLE_DOUBTS.filter((d) => ['RAISED', 'CHALLENGE_SENT', 'RESPONDED'].includes(d.status))
        .length
    : 0

  const filteredCases = sampleMode
    ? SAMPLE_CASES.filter(
        (c) =>
          c.candidate_name.toLowerCase().includes(query.toLowerCase()) ||
          c.ref.toLowerCase().includes(query.toLowerCase()) ||
          c.role_title.toLowerCase().includes(query.toLowerCase()),
      )
    : []
  const filteredRoles = sampleMode
    ? SAMPLE_ROLES.filter((r) => r.title.toLowerCase().includes(query.toLowerCase()))
    : []

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {/* Desktop Left Rail */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:justify-between border-r border-[var(--line)] bg-[var(--panel)] px-4 py-6 shrink-0">
        <div className="flex flex-col gap-6">
          <Link to="/" className="flex items-center gap-2.5 px-2">
            <Pearl size={22} />
            <div>
              <div className="font-serif text-lg text-[var(--ink)] leading-none">Aphrodite</div>
              <div className="font-mono text-[10px] text-[var(--ink-3)] mt-0.5 truncate max-w-[150px]">
                {auth.workspace.name}
              </div>
            </div>
          </Link>

          {sampleMode && (
            <div className="mx-1 rounded-xl border border-[var(--seam)]/40 bg-[var(--seam)]/10 px-3 py-2 text-[11px] font-mono text-[var(--seam)] flex items-center justify-between gap-2">
              <span>Sample workspace</span>
              <button
                type="button"
                onClick={async () => {
                  await exitSampleMode()
                  navigate('/studio/signin')
                }}
                className="underline text-[10px]"
              >
                Exit
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="mx-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink-3)] hover:border-[var(--line-2)]"
          >
            <span className="inline-flex items-center gap-2">
              <Search size={13} /> Search…
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[var(--line)]">
              /
            </kbd>
          </button>

          <nav className="flex flex-col gap-1">
            {RAIL_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2.5 rounded-xl text-sm transition ${
                      isActive
                        ? 'bg-[var(--panel-2)] text-[var(--ink)] font-medium border border-[var(--line-2)]'
                        : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-white/5'
                    }`
                  }
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </span>
                  {item.label === 'Doubts' && openDoubtsCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full font-mono text-[10px] bg-[var(--med)]/20 text-[var(--med)]">
                      {openDoubtsCount}
                    </span>
                  )}
                </NavLink>
              )
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-2 pt-4 border-t border-[var(--line)]">
          <Link to="/lab" className="px-3 py-1.5 text-xs font-mono text-[var(--ink-3)] hover:text-[var(--ink)]">
            Detection Lab →
          </Link>
          <div className="flex items-center justify-between px-3 py-1">
            <span className="text-xs text-[var(--ink-2)] truncate max-w-[130px]" title={auth.user.email}>
              {auth.user.name}
            </span>
            <button
              type="button"
              onClick={toggle}
              className="font-mono text-[10px] text-[var(--ink-3)] hover:text-[var(--ink)]"
            >
              {theme === 'dark' ? 'Marble' : 'Abyss'}
            </button>
          </div>
          <button
            type="button"
            onClick={async () => {
              await exitSampleMode()
              navigate('/studio/signin')
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[var(--ink-3)] hover:text-[var(--ink)] hover:bg-white/5"
          >
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main id="main-content" className="flex-1 min-w-0 pb-20 md:pb-8">
        <Outlet />
      </main>

      {/* Mobile Bottom Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--line)] bg-[var(--panel)]/95 backdrop-blur px-2 py-1.5 flex items-center justify-around">
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] ${
                  isActive ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'
                }`
              }
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      {/* Global Search Modal (`/` key) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--line-2)] bg-[var(--panel)] p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search candidates, CASE-0102, or roles..."
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
            />
            <div className="max-h-64 overflow-y-auto flex flex-col gap-1.5 text-sm">
              {filteredRoles.map((r) => (
                <Link
                  key={r.id}
                  to={`/studio/roles/${encodeURIComponent(r.id)}`}
                  onClick={() => setSearchOpen(false)}
                  className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--panel-2)]"
                >
                  <span>{r.title}</span>
                  <span className="font-mono text-[10px] text-[var(--ink-3)]">ROLE</span>
                </Link>
              ))}
              {filteredCases.map((c) => (
                <Link
                  key={c.id}
                  to={`/studio/cases/${encodeURIComponent(c.id)}`}
                  onClick={() => setSearchOpen(false)}
                  className="flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--panel-2)]"
                >
                  <span>
                    {c.candidate_name} · <span className="text-[var(--ink-2)]">{c.role_title}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[var(--ink-3)]">{c.ref}</span>
                </Link>
              ))}
              {!filteredRoles.length && !filteredCases.length && (
                <div className="py-4 text-center text-xs font-mono text-[var(--ink-3)]">
                  {sampleMode
                    ? 'No matching sample roles or candidates.'
                    : 'Type inside a live role or today docket to jump cleanly.'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
