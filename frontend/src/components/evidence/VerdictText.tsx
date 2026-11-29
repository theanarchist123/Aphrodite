import { Panel } from '@/components/ui/Panel'
import type { VerdictReport } from '@/lib/types'

function scrollToEvidence(evidenceId: string) {
  const el = document.querySelector(`[data-evidence-id="${evidenceId}"]`) as HTMLElement | null
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const prevOutline = el.style.outline
  el.style.outline = '2px solid var(--accent)'
  window.setTimeout(() => {
    el.style.outline = prevOutline
  }, 1400)
}

function renderSummaryWithHighlights(summary: string, highlights: string[]) {
  if (!highlights.length) return summary
  let cursorText: Array<{ text: string; hit: boolean }> = [{ text: summary, hit: false }]
  for (const h of highlights) {
    if (!h.trim()) continue
    const next: Array<{ text: string; hit: boolean }> = []
    for (const part of cursorText) {
      if (part.hit) {
        next.push(part)
        continue
      }
      const idx = part.text.toLowerCase().indexOf(h.toLowerCase())
      if (idx === -1) {
        next.push(part)
      } else {
        if (idx > 0) next.push({ text: part.text.slice(0, idx), hit: false })
        next.push({ text: part.text.slice(idx, idx + h.length), hit: true })
        if (idx + h.length < part.text.length) {
          next.push({ text: part.text.slice(idx + h.length), hit: false })
        }
      }
    }
    cursorText = next
  }

  return cursorText.map((p, i) =>
    p.hit ? (
      <mark
        key={i}
        style={{
          background:
            'linear-gradient(transparent 62%, color-mix(in srgb, var(--crit) 34%, transparent) 62%)',
          color: 'inherit',
        }}
      >
        {p.text}
      </mark>
    ) : (
      <span key={i}>{p.text}</span>
    ),
  )
}

export function VerdictText({ verdict }: { verdict: VerdictReport }) {
  const providerNote =
    verdict.provider === 'template'
      ? 'Written by deterministic fallback rules (no API key needed)'
      : `Written by ${verdict.provider} (${verdict.model}) from evidence IDs`

  return (
    <Panel title="Forensic verdict" note={providerNote}>
      <p style={{ font: '400 clamp(19px, 1.9vw, 23px)/1.55 var(--serif)', maxWidth: '58ch', margin: 0 }}>
        {renderSummaryWithHighlights(verdict.summary, verdict.highlights)}
      </p>

      {verdict.claims.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '18px 0 0', padding: 0, display: 'grid', gap: 10 }}>
          {verdict.claims.map((cl, idx) => (
            <li key={idx} style={{ fontSize: 14, color: 'var(--ink-2)' }}>
              <span>{cl.text}</span>{' '}
              <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', marginLeft: 4 }}>
                {cl.evidence.map((eid) => (
                  <button
                    key={eid}
                    type="button"
                    onClick={() => scrollToEvidence(eid)}
                    style={{
                      font: '11px var(--mono)',
                      border: '1px solid var(--line-2)',
                      background: 'none',
                      borderRadius: 6,
                      padding: '3px 8px',
                      color: 'var(--ink-2)',
                    }}
                  >
                    ↘ {eid}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
