import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { ProofGlyph } from '@/components/studio/ProofGlyph'
import { Panel } from '@/components/ui/Panel'
import { fetchDevInbox, requestMagicLink, verifyMagicToken } from '@/lib/studio-api'
import { useStudioAuth } from '@/lib/studio-auth'

export function SignInPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { enterSampleMode, completeSignIn } = useStudioAuth()

  const urlTok = params.get('token') ?? ''
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [workspaceName, setWorkspaceName] = useState('')
  const [token, setToken] = useState(urlTok)
  const verifiedTokenRef = useRef<string>('')
  const [devInbox, setDevInbox] = useState<
    Array<{ id: string; to_email: string; subject: string; link_url?: string | null; created_at: string }>
  >([])
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleVerify(rawToken: string) {
    setBusy(true)
    setErr(null)
    try {
      const me = await verifyMagicToken(rawToken)
      completeSignIn(me)
      navigate('/studio', { replace: true })
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Invalid or expired link.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    void fetchDevInbox()
      .then(setDevInbox)
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    if (urlTok && verifiedTokenRef.current !== urlTok) {
      verifiedTokenRef.current = urlTok
      setToken(urlTok)
      void handleVerify(urlTok)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTok])

  async function onRequestLink(e: FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const res = await requestMagicLink({
        email: email.trim(),
        name: name.trim() || undefined,
        workspace_name: workspaceName.trim() || undefined,
      })
      if (res.dev_token) {
        setToken(res.dev_token)
        verifiedTokenRef.current = res.dev_token
        setMsg('Dev magic link generated — signing you into Studio…')
        await handleVerify(res.dev_token)
        return
      }
      setMsg('Sign-in link sent to your inbox.')
      const inbox = await fetchDevInbox().catch(() => [])
      setDevInbox(inbox)
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to send magic link.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen wrap py-10 flex flex-col items-center justify-center gap-6">
      <Link to="/" className="font-mono text-xs text-[var(--ink-3)] hover:text-[var(--ink)]">
        ← Back to Aphrodite
      </Link>

      {/* Signature: Pearl + 4 proof glyphs */}
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex items-center gap-3">
          <ProofGlyph state="proven" size={16} />
          <ProofGlyph state="resolved" size={16} />
          <Pearl size={34} />
          <ProofGlyph state="in_doubt" size={16} />
          <ProofGlyph state="open" size={16} />
        </div>
        <h1 className="text-3xl font-serif text-[var(--ink)]">Sign in to Studio</h1>
        <p className="text-sm text-[var(--ink-2)] max-w-md">
          Passwordless email magic link for owners, recruiters, hiring managers, and interviewers.
        </p>
      </div>

      <div className="w-full max-w-md flex flex-col gap-4">
        <Panel title="Email Magic Link">
          <form onSubmit={onRequestLink} className="flex flex-col gap-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="priya@company.com"
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name (first time)"
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink)]"
              />
              <input
                type="text"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="Company (first time)"
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--ink)]"
              />
            </div>

            {msg && <div className="text-xs font-mono text-[var(--low)]">{msg}</div>}
            {err && <div className="text-xs font-mono text-[var(--crit)]">{err}</div>}

            <button type="submit" disabled={busy} className="aph-btn primary">
              {busy ? 'Sending...' : 'Send Sign-In Link'}
            </button>
          </form>

          {token && (
            <div className="mt-4 pt-4 border-t border-[var(--line)] flex flex-col gap-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                Dev Link Ready
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerify(token)}
                className="aph-btn primary text-xs"
              >
                Verify & Enter Studio
              </button>
            </div>
          )}
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-[var(--ink)]">Explore without signing in</div>
              <div className="text-xs text-[var(--ink-2)]">
                Northwind Labs · 3 roles · 8 candidates in all states
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                enterSampleMode()
                navigate('/studio')
              }}
              className="aph-btn"
            >
              Enter sample workspace
            </button>
          </div>
        </Panel>

        {devInbox.length > 0 && (
          <Panel title="Dev Inbox" note="Recent local emails">
            <div className="flex flex-col gap-2 max-h-40 overflow-y-auto text-xs">
              {devInbox.slice(0, 5).map((m) => (
                <div key={m.id} className="rounded-lg bg-[var(--panel-2)] p-2.5 flex justify-between gap-2">
                  <div>
                    <div className="font-medium text-[var(--ink)]">{m.subject}</div>
                    <div className="font-mono text-[10px] text-[var(--ink-3)]">{m.to_email}</div>
                  </div>
                  {m.link_url && (
                    <Link to={m.link_url} className="text-[var(--accent)] hover:underline shrink-0">
                      Open link
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  )
}
