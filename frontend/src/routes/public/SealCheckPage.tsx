import { useEffect, useState, type FormEvent } from 'react'
import { ThemeToggle } from '@/components/ui/Motion'
import { Link, useSearchParams } from 'react-router-dom'
import { Pearl } from '@/components/brand/Pearl'
import { PressedSeal } from '@/components/studio/PressedSeal'
import { Panel } from '@/components/ui/Panel'
import { checkPublicSeal } from '@/lib/studio-api'
import type { SealCheckResult } from '@/lib/studio-types'
import { SAMPLE_SEAL_RESULTS } from '@/mocks/master-fixtures'

export function SealCheckPage() {
  const [params] = useSearchParams()
  const initial = params.get('c') ?? ''
  const [code, setCode] = useState(initial)
  const [result, setResult] = useState<SealCheckResult | null>(null)
  const [busy, setBusy] = useState(false)

  async function runCheck(targetCode: string) {
    const clean = targetCode.trim().toUpperCase()
    if (!clean) return
    setBusy(true)
    try {
      const sampleHit = SAMPLE_SEAL_RESULTS[clean]
      if (sampleHit) {
        setResult(sampleHit)
        return
      }
      const res = await checkPublicSeal(clean)
      setResult(res)
    } catch {
      setResult({
        valid: false,
        status: 'invalid',
        code: clean,
        reason: 'This code was not issued by any Aphrodite workspace.',
      })
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (initial) void runCheck(initial)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void runCheck(code)
  }

  return (
    <div className="min-h-screen wrap py-10 max-w-2xl flex flex-col gap-7 aph-rise">
      <div className="flex items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <Pearl size={22} />
          <span className="font-serif text-xl text-[var(--ink)]">Aphrodite</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link to="/" className="aph-btn !py-2">
            ← Home
          </Link>
        </div>
      </div>

      <div className="text-center flex flex-col gap-2">
        <div className="eyebrow">Public Verification</div>
        <h1 className="text-[clamp(40px,6vw,64px)] font-serif leading-none">Is this offer <span className="italic text-[var(--ink-3)]">real?</span></h1>
        <p className="text-sm text-[var(--ink-2)]">
          Verify any Aphrodite invitation or offer letter code before sharing personal details.
        </p>
      </div>

      <Panel>
        <form onSubmit={onSubmit} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Paste seal code (e.g. NW7K-4QPM-2XRA)"
            className="flex-1 px-4 py-3.5 font-mono text-[15px] tracking-[0.12em]"
          />
          <button type="submit" disabled={busy || !code.trim()} className="aph-btn primary">
            {busy ? 'Checking...' : 'Verify Seal'}
          </button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-mono text-[var(--ink-3)]">
          <span>Try sample code:</span>
          <button
            type="button"
            onClick={() => {
              setCode('NW7K-4QPM-2XRA')
              void runCheck('NW7K-4QPM-2XRA')
            }}
            className="aph-link text-[var(--accent)]"
          >
            NW7K-4QPM-2XRA
          </button>
        </div>
      </Panel>

      {result && <PressedSeal seal={result} />}

      {/* Always-shown safety advisory */}
      <Panel>
        <div className="eyebrow text-[var(--med)]">Candidate Safety Rule</div>
        <p className="text-sm text-[var(--ink)] mt-1 font-medium">
          Real employers on Aphrodite never ask for money for interviews, training, equipment, or
          offers.
        </p>
        <p className="text-xs text-[var(--ink-2)] mt-1">
          If someone claiming to hire asks for payment or deposits, stop immediately and report to{' '}
          <span className="font-mono">cybercrime.gov.in</span> (India) or your local cybercrime
          authority.
        </p>
      </Panel>
    </div>
  )
}
