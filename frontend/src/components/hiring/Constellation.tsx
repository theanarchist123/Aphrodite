import { Link } from 'react-router-dom'
import type { DoppelgangerAlertRecord } from '@/lib/hiring-types'

interface NodeItem {
  id: string
  ref: string
  display_name: string
  role: string
}

export function Constellation({
  nodes,
  alerts,
  selectedAlertId,
  onSelectAlert,
}: {
  nodes: NodeItem[]
  alerts: DoppelgangerAlertRecord[]
  selectedAlertId: string | null
  onSelectAlert: (id: string) => void
}) {
  if (!nodes.length || !alerts.length) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--line-2)] p-8 text-center text-sm text-[var(--ink-3)]">
        No cross-candidate similarity links active across stored dossiers.
      </div>
    )
  }

  const width = 620
  const height = 280
  const cx = width / 2
  const cy = height / 2
  const rx = 210
  const ry = 92

  const posMap = new Map<string, { x: number; y: number }>()
  nodes.forEach((n, idx) => {
    const angle = (idx / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2
    posMap.set(n.id, {
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle),
    })
  })

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-4 overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[660px] mx-auto block"
        role="img"
        aria-label="Cross-candidate similarity constellation graph"
      >
        {alerts.map((al) => {
          const srcId = al.source_candidate_id || nodes[0]?.id
          const dstId = al.other_candidate_id
          if (!srcId) return null
          const p1 = posMap.get(srcId)
          const p2 = posMap.get(dstId)
          if (!p1 || !p2) return null

          const active = selectedAlertId === al.id
          const strokeColor =
            al.status === 'dismissed'
              ? 'var(--ink-3)'
              : al.status === 'confirmed'
                ? 'var(--crit)'
                : 'var(--accent)'

          const mx = (p1.x + p2.x) / 2
          const my = (p1.y + p2.y) / 2 - 12

          return (
            <g
              key={al.id}
              onClick={() => onSelectAlert(al.id)}
              className="cursor-pointer"
            >
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={strokeColor}
                strokeWidth={active ? 3 : 2}
                strokeDasharray={al.status === 'dismissed' ? '4 4' : 'none'}
                opacity={al.status === 'dismissed' ? 0.45 : 0.9}
              />
              <rect
                x={mx - 36}
                y={my - 10}
                width={72}
                height={18}
                rx={9}
                fill="var(--panel)"
                stroke={strokeColor}
                strokeWidth={1}
              />
              <text
                x={mx}
                y={my + 2}
                textAnchor="middle"
                fill="var(--ink)"
                fontSize={10}
                fontFamily="var(--mono)"
              >
                {al.modality.toUpperCase()} {Math.round(al.similarity * 100)}%
              </text>
            </g>
          )
        })}

        {nodes.map((node) => {
          const pos = posMap.get(node.id)
          if (!pos) return null
          return (
            <g key={node.id}>
              <circle
                cx={pos.x}
                cy={pos.y}
                r={18}
                fill="var(--panel)"
                stroke="var(--accent)"
                strokeWidth={2}
              />
              <text
                x={pos.x}
                y={pos.y + 4}
                textAnchor="middle"
                fill="var(--ink)"
                fontSize={10}
                fontFamily="var(--mono)"
              >
                {node.ref.replace('CAN-', '')}
              </text>
              <text
                x={pos.x}
                y={pos.y + 34}
                textAnchor="middle"
                fill="var(--ink)"
                fontSize={12}
                fontFamily="var(--sans)"
              >
                {node.display_name}
              </text>
            </g>
          )
        })}
      </svg>

      <div className="flex flex-wrap justify-center gap-3 pt-2">
        {nodes.map((n) => (
          <Link
            key={n.id}
            to={`/hiring/c/${encodeURIComponent(n.id)}`}
            className="text-xs font-mono text-[var(--accent)] hover:underline"
          >
            Open {n.ref} ({n.display_name})
          </Link>
        ))}
      </div>
    </div>
  )
}
