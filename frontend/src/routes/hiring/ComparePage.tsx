import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Mirror } from '@/components/hiring/Mirror'
import { Panel } from '@/components/ui/Panel'
import { ApiClientError } from '@/lib/api'
import { compareCandidateStages, compareTwoMedia } from '@/lib/hiring-api'
import type { CompareResult } from '@/lib/hiring-types'

export function ComparePage() {
  const { id, a, b } = useParams<{ id?: string; a?: string; b?: string }>()
  const isCandidateMode = Boolean(id && a && b)

  const [fileA, setFileA] = useState<File | null>(null)
  const [fileB, setFileB] = useState<File | null>(null)
  const [manualResult, setManualResult] = useState<CompareResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)

  const candidateQuery = useQuery({
    queryKey: ['hiring-compare', id, a, b],
    queryFn: () => compareCandidateStages(id!, a!, b!),
    enabled: isCandidateMode,
  })

  const runCompare = async () => {
    if (!fileA || !fileB) return
    setErrMsg(null)
    setBusy(true)
    try {
      const res = await compareTwoMedia(fileA, fileB)
      setManualResult(res)
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? `${err.message} ${err.hint}` : 'Comparison failed.')
    } finally {
      setBusy(false)
    }
  }

  const activeResult = isCandidateMode ? candidateQuery.data : manualResult

  return (
    <div className="aph-rise">
      <div style={{ padding: '24px 0 28px', display: 'flex', justifyContent: 'space-between', alignItems: 'end', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div className="eyebrow">Aphrodite Hiring · The Mirror</div>
          <h1 style={{ font: '400 clamp(40px, 5.4vw, 68px)/1 var(--serif)', marginTop: 10 }}>
            Same person across stages?
          </h1>
        </div>
        <Link className="aph-btn" to={id ? `/hiring/c/${id}` : '/hiring'}>
          ← Back to Hiring
        </Link>
      </div>

      {!isCandidateMode && (
        <Panel title="Compare two uploads" note="Face (VGGFace2) + Voice (ECAPA-TDNN)" className="mb-6">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            <label style={{ display: 'grid', gap: 8 }}>
              <span className="eyebrow">Stage A (photo, video, or audio)</span>
              <input type="file" accept="image/*,audio/*,video/*" onChange={(e) => setFileA(e.target.files?.[0] ?? null)} />
            </label>
            <label style={{ display: 'grid', gap: 8 }}>
              <span className="eyebrow">Stage B (photo, video, or audio)</span>
              <input type="file" accept="image/*,audio/*,video/*" onChange={(e) => setFileB(e.target.files?.[0] ?? null)} />
            </label>
          </div>

          <div style={{ marginTop: 18, display: 'flex', gap: 12, alignItems: 'center' }}>
            <button
              type="button"
              className="aph-btn primary"
              disabled={!fileA || !fileB || busy}
              onClick={() => void runCompare()}
            >
              {busy ? 'Comparing…' : 'Run Mirror comparison →'}
            </button>
          </div>
          {errMsg && <p style={{ color: 'var(--crit)', marginTop: 12 }}>{errMsg}</p>}
        </Panel>
      )}

      {isCandidateMode && candidateQuery.isLoading && (
        <Panel title="Loading stage comparison">
          <p className="note">Retrieving stored embeddings and stage frames…</p>
        </Panel>
      )}

      {activeResult && <Mirror result={activeResult} />}
    </div>
  )
}
