import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listAlerts, reviewAlert } from '@/lib/hiring-api'
import { Constellation } from '@/components/hiring/Constellation'
import { Panel } from '@/components/ui/Panel'

export function AlertsPage() {
  const qc = useQueryClient()
  const query = useQuery({
    queryKey: ['hiring-alerts'],
    queryFn: listAlerts,
  })

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const reviewMut = useMutation({
    mutationFn: ({
      alertId,
      status,
      reviewNote,
    }: {
      alertId: string
      status: 'dismissed' | 'confirmed'
      reviewNote: string
    }) => reviewAlert(alertId, status, reviewNote),
    onSuccess: () => {
      setNote('')
      setErr(null)
      qc.invalidateQueries({ queryKey: ['hiring-alerts'] })
      qc.invalidateQueries({ queryKey: ['hiring-candidates'] })
    },
    onError: (e) => {
      setErr(e instanceof Error ? e.message : 'Unable to save review decision.')
    },
  })

  const alerts = query.data?.alerts ?? []
  const nodes = query.data?.nodes ?? []
  const activeAlert = alerts.find((a) => a.id === selectedId) ?? alerts[0] ?? null

  function submitReview(e: FormEvent, status: 'dismissed' | 'confirmed') {
    e.preventDefault()
    if (!activeAlert) return
    if (!note.trim()) {
      setErr('Please enter a brief review note before confirming or dismissing.')
      return
    }
    reviewMut.mutate({ alertId: activeAlert.id, status, reviewNote: note.trim() })
  }

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Aphrodite · Cross-Candidate Links</div>
          <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">
            Linked-Profile Constellation
          </h1>
          <p className="text-sm text-[var(--ink-2)] mt-1 max-w-2xl">
            Surfaces high-similarity biometric signals seen across separate applications. Always
            verify human context before taking action (for example: re-applied for another role or
            shared studio lighting).
          </p>
        </div>

        <Link to="/hiring" className="aph-btn">
          ← Dossier Wall
        </Link>
      </div>

      <Panel title="Star Graph" note={`${alerts.length} alert${alerts.length === 1 ? '' : 's'}`}>
        <Constellation
          nodes={nodes}
          alerts={alerts}
          selectedAlertId={activeAlert?.id ?? null}
          onSelectAlert={setSelectedId}
        />
      </Panel>

      {activeAlert && (
        <Panel title="Human Review Decision" note={`Status: ${activeAlert.status.toUpperCase()}`}>
          <div className="flex flex-col gap-4">
            <div className="text-sm text-[var(--ink)]">
              Link:{' '}
              <strong>
                {activeAlert.source_name ?? activeAlert.source_ref ?? 'Candidate A'}
              </strong>{' '}
              ↔{' '}
              <strong>
                {activeAlert.other_name ?? activeAlert.other_ref}
              </strong>{' '}
              ({activeAlert.modality} similarity{' '}
              <span className="font-mono">{Math.round(activeAlert.similarity * 100)}%</span>)
            </div>

            {activeAlert.note && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-xs font-mono text-[var(--ink-2)]">
                Recorded note: {activeAlert.note}
              </div>
            )}

            <form className="flex flex-col gap-3">
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Required review note (e.g. 'Confirmed duplicate profile' or 'Same person legitimately applied to two roles')..."
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
              />
              {err && <div className="text-xs text-[var(--crit)]">{err}</div>}
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={reviewMut.isPending}
                  onClick={(e) => submitReview(e, 'confirmed')}
                  className="aph-btn primary"
                >
                  Confirm Same Person
                </button>
                <button
                  type="button"
                  disabled={reviewMut.isPending}
                  onClick={(e) => submitReview(e, 'dismissed')}
                  className="aph-btn"
                >
                  Dismiss False Match
                </button>
              </div>
            </form>
          </div>
        </Panel>
      )}
    </div>
  )
}
