import { useEffect, useState } from 'react'
import { Panel } from '@/components/ui/Panel'
import { toggleActionDone } from '@/lib/api'
import type { PlaybookAction } from '@/lib/types'

export function Playbook({
  scanId,
  actions,
  isSample = false,
}: {
  scanId: string
  actions: PlaybookAction[]
  isSample?: boolean
}) {
  const [checked, setChecked] = useState<boolean[]>(() => actions.map((a) => a.done))

  useEffect(() => {
    setChecked(actions.map((a) => a.done))
  }, [actions])

  if (!actions.length) return null

  const doneCount = checked.filter(Boolean).length

  const handleToggle = async (idx: number) => {
    const nextVal = !checked[idx]
    setChecked((prev) => prev.map((v, i) => (i === idx ? nextVal : v)))
    if (isSample) return
    try {
      await toggleActionDone(scanId, idx, nextVal)
    } catch {
      // Revert if persistence call fails
      setChecked((prev) => prev.map((v, i) => (i === idx ? !nextVal : v)))
    }
  }

  return (
    <Panel title="Action playbook" note={`${doneCount} of ${actions.length} done`}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {actions.map((act, idx) => {
          const isDone = Boolean(checked[idx])
          const inputId = `playbook-item-${idx}`
          return (
            <li
              key={`${act.title}-${idx}`}
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 1fr auto',
                gap: 14,
                alignItems: 'start',
                padding: '15px 0',
                borderTop: '1px solid var(--line)',
              }}
            >
              <input
                id={inputId}
                type="checkbox"
                checked={isDone}
                onChange={() => void handleToggle(idx)}
                style={{ width: 19, height: 19, margin: '3px 0 0', accentColor: '#9F82F0' }}
              />
              <label htmlFor={inputId} style={{ cursor: 'pointer' }}>
                <b
                  style={{
                    display: 'block',
                    textDecoration: isDone ? 'line-through' : 'none',
                    color: isDone ? 'var(--ink-3)' : 'var(--ink)',
                  }}
                >
                  {act.title}
                </b>
                <span style={{ fontSize: 13.5, color: 'var(--ink-2)' }}>{act.detail}</span>
              </label>
              <span
                className="note"
                style={{ whiteSpace: 'nowrap', paddingTop: 4, fontSize: 11 }}
              >
                {act.urgency.replace('_', ' ')}
              </span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
