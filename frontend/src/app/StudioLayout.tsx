import { useQuery } from '@tanstack/react-query'
import { fetchCandidateDirectory } from '@/lib/candidate-directory'
import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CalendarClock,
  CornerDownLeft,
  FlaskConical,
  LogOut,
  Search,
  Users,
  Settings,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { AnimatedOutlet, EASE_OUT, ThemeToggle } from '@/components/ui/Motion'
import { useStudioAuth } from '@/lib/studio-auth'
import { SAMPLE_CASES, SAMPLE_DOUBTS, SAMPLE_ROLES } from '@/mocks/master-fixtures'

const RAIL_ITEMS = [
  { to: '/studio', label: 'Today', icon: CalendarClock, end: true },
  { to: '/studio/candidates', label: 'Candidates', icon: Users, end: false },
  { to: '/studio/roles', label: 'Jobs', icon: Briefcase, end: false },
  { to: '/studio/doubts', label: 'Reviews', icon: AlertTriangle, end: false },
  { to: '/studio/insights', label: 'Insights', icon: BarChart3, end: false },
  { to: '/studio/settings', label: 'Settings', icon: Settings, end: false },
]

function isActivePath(pathname: string, to: string, end: boolean) {
  if (end) return pathname === to || pathname === `${to}/`
  return pathname === to || pathname.startsWith(`${to}/`)
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function StudioLayout() {
  const { auth, sampleMode, loading, exitSampleMode, connectionError, refreshAuth } = useStudioAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const directory = useQuery({ queryKey: ['candidate-directory', auth?.workspace.id, sampleMode], queryFn: fetchCandidateDirectory, enabled: Boolean(auth) && !sampleMode && searchOpen })
  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <motion.div animate={{ scale: [1, 1.12, 1] }} transition={{ duration: 1.6, repeat: Infinity }}>
          <Pearl size={30} />
        </motion.div>
        <span className="text-xs text-[var(--ink-3)]">Opening your Studio…</span>
      </div>
    )
  }

  if (connectionError) {
    return <div className="min-h-screen flex flex-col items-center justify-center gap-5">
      <p role="alert">Studio could not check your session. Please retry when the service is available.</p>
      <button className="aph-btn primary" onClick={() => void refreshAuth()}>Retry connection</button>
    </div>
  }

  if (!auth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center aph-rise">
        <Pearl size={34} />
        <h1 className="text-4xl font-serif text-[var(--ink)]">Sign in to Studio</h1>
        <p className="text-sm text-[var(--ink-2)] max-w-md">
          Use an email magic link, or open the Northwind Labs sample workspace to explore the whole
          hiring flow.
        </p>
        <Link to="/studio/signin" className="aph-btn primary">
          Continue to sign in
        </Link>
      </div>
    )
  }

  const openDoubtsCount = sampleMode
    ? SAMPLE_DOUBTS.filter((d) => ['RAISED', 'CHALLENGE_SENT', 'RESPONDED'].includes(d.status))
        .length
    : 0

  const q = query.toLowerCase()
  const filteredCases = sampleMode
    ? SAMPLE_CASES.filter(
        (c) =>
          c.candidate_name.toLowerCase().includes(q) ||
          c.ref.toLowerCase().includes(q) ||
          c.role_title.toLowerCase().includes(q),
      )
    : (directory.data?.cases ?? []).filter(c => (c.candidate_name + ' ' + c.ref + ' ' + c.role_title).toLowerCase().includes(q))
  const filteredRoles = sampleMode ? SAMPLE_ROLES.filter((r) => r.title.toLowerCase().includes(q)) : (directory.data?.roles ?? []).filter(r => r.title.toLowerCase().includes(q))

  async function signOut() {
    await exitSampleMode()
    navigate('/studio/signin')
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop rail */}
      <aside className="hidden md:flex md:w-[248px] md:flex-col md:justify-between shrink-0 sticky top-0 h-screen px-3 py-5 border-r border-[var(--line)] bg-[color-mix(in_srgb,var(--panel)_70%,transparent)] backdrop-blur-xl">
        <div className="flex flex-col gap-5">
          <Link to="/" className="group flex items-center gap-3 px-2.5 py-1">
            <span className="transition-transform duration-500 group-hover:rotate-[200deg]">
              <Pearl size={26} />
            </span>
            <div className="min-w-0">
              <div className="font-serif text-[22px] leading-none text-[var(--ink)]">Aphrodite</div>
              <div className="text-[11px] text-[var(--ink-3)] mt-1 truncate max-w-[150px]">
                {auth.workspace.name}
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="mx-1 flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[13px] text-[var(--ink-3)] shadow-[var(--shadow-sm)] hover:border-[var(--line-2)] hover:text-[var(--ink-2)]"
          >
            <span className="inline-flex items-center gap-2">
              <Search size={14} /> Search
            </span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-md border border-[var(--line)] bg-[var(--panel-2)]">
              Ctrl K
            </kbd>
          </button>

          <nav className="flex flex-col gap-0.5" aria-label="Studio">
            {RAIL_ITEMS.map((item) => {
              const Icon = item.icon
              const active = isActivePath(pathname, item.to, item.end)
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={`relative flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] ${
                    active ? 'text-[var(--ink)] font-medium' : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="studio-rail-active"
                      className="absolute inset-0 rounded-xl bg-[var(--panel)] border border-[var(--line-2)] shadow-[var(--shadow-md)]"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative inline-flex items-center gap-2.5">
                    <Icon size={16} className={active ? 'text-[var(--accent)]' : ''} />
                    <span>{item.label}</span>
                  </span>
                  {item.label === 'Doubts' && openDoubtsCount > 0 && (
                    <span className="relative min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full font-mono text-[10.5px] bg-[color-mix(in_srgb,var(--med)_18%,transparent)] text-[var(--med)]">
                      {openDoubtsCount}
                    </span>
                  )}
                </NavLink>
              )
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3">
          {sampleMode && (
            <div className="mx-1 rounded-xl border border-[color-mix(in_srgb,var(--seam)_35%,transparent)] bg-[color-mix(in_srgb,var(--seam)_8%,transparent)] px-3 py-2.5 text-[12px] text-[var(--ink-2)]">
              <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--seam)] aph-live" /> Sample workspace
              </div>
              <div className="mt-1 text-[11.5px] text-[var(--ink-3)]">Fictional data from Northwind Labs.</div>
            </div>
          )}

          <Link
            to="/lab"
            className="mx-1 group flex items-center justify-between rounded-xl px-3 py-2 text-[13px] text-[var(--ink-2)] hover:bg-[var(--panel)] hover:text-[var(--ink)]"
          >
            <span className="inline-flex items-center gap-2.5">
              <FlaskConical size={15} /> Detection Lab
            </span>
            <ArrowUpRight size={14} className="opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition" />
          </Link>

          <div className="mx-1 flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-2 shadow-[var(--shadow-sm)]">
            <span className="h-8 w-8 shrink-0 rounded-full [background:var(--nacre)] text-[var(--on-nacre)] inline-flex items-center justify-center text-[11px] font-semibold">
              {initials(auth.user.name || auth.user.email)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-[var(--ink)] truncate">{auth.user.name}</div>
              <div className="text-[11px] text-[var(--ink-3)] capitalize truncate">{auth.role}</div>
            </div>
            <ThemeToggle />
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
              className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[var(--ink-3)] hover:text-[var(--crit)] hover:bg-[var(--panel-2)]"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--panel)_85%,transparent)] backdrop-blur-xl">
        <Link to="/" className="inline-flex items-center gap-2">
          <Pearl size={22} />
          <span className="font-serif text-xl">Aphrodite</span>
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-[var(--line-2)] bg-[var(--panel)]"
          >
            <Search size={15} />
          </button>
          <ThemeToggle />
        </div>
      </header>

      <main id="main-content" className="aph-fluid flex-1 min-w-0 pb-24 md:pb-10">
        {auth.storage === 'ephemeral' && (
          <div role="alert" className="my-4 rounded-xl border border-[var(--high)] p-4 text-sm">
            Temporary storage detected. A server restart can erase invites, sessions and uploads.
            Before collecting candidate documents, configure Supabase or mount a persistent disk.
          </div>
        )}
        <AnimatedOutlet />
      </main>

      {/* Mobile bottom bar */}
      <nav className="md:hidden fixed bottom-3 inset-x-3 z-40 rounded-2xl border border-[var(--line-2)] bg-[color-mix(in_srgb,var(--panel)_90%,transparent)] backdrop-blur-xl shadow-[var(--shadow-lg)] px-1.5 py-1.5 flex items-center justify-around">
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon
          const active = isActivePath(pathname, item.to, item.end)
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={`relative flex flex-col items-center gap-0.5 px-1.5 py-1.5 rounded-xl text-[10.5px] ${
                active ? 'text-[var(--ink)]' : 'text-[var(--ink-3)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="studio-bottom-active"
                  className="absolute inset-0 rounded-xl bg-[var(--panel-2)]"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <Icon size={17} className={`relative ${active ? 'text-[var(--accent)]' : ''}`} />
              <span className="relative">{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      {/* Command palette */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div
            className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[rgba(10,8,6,0.45)] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setSearchOpen(false)}
          >
            <motion.div
              className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--line-2)] bg-[var(--panel)] shadow-[var(--shadow-lg)]"
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.25, ease: EASE_OUT }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 px-4 border-b border-[var(--line)]">
                <Search size={16} className="text-[var(--ink-3)]" />
                <input
                  autoFocus
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search candidates, case numbers or roles"
                  className="!border-0 !shadow-none !bg-transparent !rounded-none w-full py-4 text-[15px] focus:!shadow-none"
                />
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-md border border-[var(--line)] text-[var(--ink-3)]">
                  Esc
                </kbd>
              </div>
              <div className="max-h-80 overflow-y-auto p-2 flex flex-col gap-0.5 text-sm">
                {filteredRoles.length > 0 && (
                  <div className="px-3 pt-2 pb-1 text-[11px] font-medium text-[var(--ink-3)]">Roles</div>
                )}
                {filteredRoles.map((r) => (
                  <Link
                    key={r.id}
                    to={`/studio/roles/${encodeURIComponent(r.id)}`}
                    onClick={() => setSearchOpen(false)}
                    className="group flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[var(--panel-2)]"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Briefcase size={15} className="text-[var(--ink-3)]" /> {r.title}
                    </span>
                    <CornerDownLeft size={14} className="text-[var(--ink-3)] opacity-0 group-hover:opacity-100" />
                  </Link>
                ))}
                {filteredCases.length > 0 && (
                  <div className="px-3 pt-3 pb-1 text-[11px] font-medium text-[var(--ink-3)]">Candidates</div>
                )}
                {filteredCases.map((c) => (
                  <Link
                    key={c.id}
                    to={`/studio/cases/${encodeURIComponent(c.id)}`}
                    onClick={() => setSearchOpen(false)}
                    className="group flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[var(--panel-2)]"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span className="h-6 w-6 shrink-0 rounded-full bg-[var(--panel-3)] text-[10px] font-semibold inline-flex items-center justify-center">
                        {initials(c.candidate_name)}
                      </span>
                      <span className="truncate">
                        {c.candidate_name} <span className="text-[var(--ink-3)]">· {c.role_title}</span>
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-3)]">{c.ref}</span>
                  </Link>
                ))}
                {!filteredRoles.length && !filteredCases.length && (
                  <div className="py-10 text-center text-[13px] text-[var(--ink-3)]">
                    {directory.isError ? 'Search could not load. Open Candidates to retry.' : directory.isLoading ? 'Loading candidates…' : 'Nothing matches that search.'}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
