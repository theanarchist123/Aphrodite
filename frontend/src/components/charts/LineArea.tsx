import { scaleLinear } from 'd3-scale'
import { area, line } from 'd3-shape'
import { useId, useState } from 'react'

export interface LineAreaPoint {
  xLabel: string
  value: number
  tooltip: string
}

export function LineArea({
  points,
  maxValue = 100,
  ticks = [0, 50, 100],
  threshold,
  color = 'var(--crit)',
  ariaLabel,
  onSelectIndex,
}: {
  points: LineAreaPoint[]
  maxValue?: number
  ticks?: number[]
  threshold?: number
  color?: string
  ariaLabel: string
  onSelectIndex?: (index: number) => void
}) {
  const gradId = useId()
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  if (!points.length) {
    return <p className="note">No series data available.</p>
  }

  const W = 640
  const H = 210
  const L = 34
  const R = 10
  const T = 14
  const B = 26

  const xScale = scaleLinear()
    .domain([0, Math.max(1, points.length - 1)])
    .range([L, W - R])

  const yScale = scaleLinear().domain([0, maxValue]).range([H - B, T])

  const lineGen = line<LineAreaPoint>()
    .x((_, i) => xScale(i))
    .y((d) => yScale(d.value))

  const areaGen = area<LineAreaPoint>()
    .x((_, i) => xScale(i))
    .y0(yScale(0))
    .y1((d) => yScale(d.value))

  const linePath = lineGen(points) ?? ''
  const areaPath = areaGen(points) ?? ''
  const lastIdx = points.length - 1
  const labelIndices = Array.from(new Set([0, Math.floor(lastIdx / 2), lastIdx]))

  const activePoint = hoverIdx != null ? points[hoverIdx] : null

  return (
    <div style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        style={{ display: 'block', width: '100%', height: 'auto', overflow: 'visible' }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          if (!rect.width) return
          const svgX = ((e.clientX - rect.left) / rect.width) * W
          const rawIdx = Math.round(xScale.invert(svgX))
          setHoverIdx(Math.max(0, Math.min(lastIdx, rawIdx)))
        }}
        onPointerLeave={() => setHoverIdx(null)}
        onClick={() => {
          if (hoverIdx != null && onSelectIndex) onSelectIndex(hoverIdx)
        }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.32 }} />
            <stop offset="100%" style={{ stopColor: color, stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={L}
              x2={W - R}
              y1={yScale(t)}
              y2={yScale(t)}
              style={{ stroke: 'var(--line)' }}
            />
            <text
              x={L - 8}
              y={yScale(t) + 3}
              textAnchor="end"
              style={{ font: '10.5px var(--mono)', fill: 'var(--ink-3)' }}
            >
              {t}
            </text>
          </g>
        ))}

        {labelIndices.map((idx) => (
          <text
            key={idx}
            x={xScale(idx)}
            y={H - 6}
            textAnchor={idx === 0 ? 'start' : idx === lastIdx ? 'end' : 'middle'}
            style={{ font: '10.5px var(--mono)', fill: 'var(--ink-3)' }}
          >
            {points[idx]?.xLabel ?? ''}
          </text>
        ))}

        {threshold != null && (
          <line
            x1={L}
            x2={W - R}
            y1={yScale(threshold)}
            y2={yScale(threshold)}
            style={{ stroke: 'var(--ink-3)', strokeDasharray: '3 5' }}
          />
        )}

        <path d={areaPath} style={{ fill: `url(#${gradId})` }} />
        <path
          d={linePath}
          style={{ fill: 'none', stroke: color, strokeWidth: 2, strokeLinejoin: 'round' }}
        />

        <circle
          cx={xScale(lastIdx)}
          cy={yScale(points[lastIdx]?.value ?? 0)}
          r={4}
          style={{ fill: color, stroke: 'var(--panel)', strokeWidth: 2 }}
        />

        {hoverIdx != null && activePoint && (
          <g>
            <line
              x1={xScale(hoverIdx)}
              x2={xScale(hoverIdx)}
              y1={T}
              y2={H - B}
              style={{ stroke: 'var(--ink-3)' }}
            />
            <circle
              cx={xScale(hoverIdx)}
              cy={yScale(activePoint.value)}
              r={5}
              style={{ fill: color, stroke: 'var(--panel)', strokeWidth: 2 }}
            />
          </g>
        )}
      </svg>

      {hoverIdx != null && activePoint && (
        <div
          style={{
            position: 'absolute',
            left: `${Math.max(12, Math.min(88, (xScale(hoverIdx) / W) * 100))}%`,
            top: `${(yScale(activePoint.value) / H) * 100}%`,
            transform: 'translate(-50%, calc(-100% - 12px))',
            pointerEvents: 'none',
            zIndex: 5,
            background: 'var(--ink)',
            color: 'var(--bg)',
            font: '12px/1.45 var(--mono)',
            padding: '7px 10px',
            borderRadius: 8,
            whiteSpace: 'nowrap',
          }}
        >
          {activePoint.tooltip}
        </div>
      )}
    </div>
  )
}
