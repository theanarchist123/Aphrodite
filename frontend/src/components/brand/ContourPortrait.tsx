import { useEffect, useRef } from 'react'
import { useTheme } from '@/lib/theme'

export interface ContourFinding {
  label: string
  x: number
  y: number
  flip?: boolean
}

export interface ContourPortraitProps {
  mode?: 'surface' | 'heat' | 'lens'
  strength?: number
  arched?: boolean
  captionLeft?: string
  captionRight?: string
  findings?: ContourFinding[]
  interactive?: boolean
  className?: string
}

const g = (u: number, v: number, a: number, b: number, su: number, sv: number) =>
  Math.exp(-(((u - a) / su) ** 2) - ((v - b) / sv) ** 2)

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function halfW(v: number): number {
  if (v < -1.08 || v > 1.04) return 0
  const b = v < 0 ? 1.08 : 1.04
  return (
    0.74 *
    Math.sqrt(Math.max(0, 1 - Math.abs(v / b) ** 2.3)) *
    (1 - 0.2 * Math.max(0, v) ** 1.6)
  )
}

function faceZ(u: number, v: number): number {
  const w = halfW(v)
  let z = 0
  if (w > 0 && Math.abs(u) < w) {
    const edge = Math.pow(1 - (u / w) ** 2, 0.5)
    z = 0.5 * edge * smoothstep(1.08, 0.55, Math.abs(v))
    let f = 0
    for (const s of [-1, 1]) {
      f +=
        0.075 * g(u, v, s * 0.29, -0.21, 0.23, 0.055) -
        0.15 * g(u, v, s * 0.29, -0.085, 0.17, 0.085) +
        0.085 * g(u, v, s * 0.29, -0.06, 0.115, 0.052) -
        0.04 * g(u, v, s * 0.29, -0.052, 0.12, 0.011) -
        0.022 * g(u, v, s * 0.29, -0.115, 0.14, 0.011) +
        0.05 * g(u, v, s * 0.44, 0.14, 0.17, 0.15) +
        0.075 * g(u, v, s * 0.095, 0.285, 0.055, 0.045)
    }
    f +=
      0.17 *
        Math.exp(-((u / 0.062) ** 2)) *
        smoothstep(-0.2, 0.24, v) *
        smoothstep(0.34, 0.25, v) +
      0.12 * g(u, v, 0, 0.255, 0.085, 0.06) -
      0.06 * g(u, v, 0, 0.355, 0.12, 0.026) +
      0.088 * g(u, v, 0, 0.485, 0.19, 0.034) -
      0.026 * g(u, v, 0, 0.455, 0.03, 0.03) -
      0.1 * g(u, v, 0, 0.532, 0.21, 0.012) +
      0.1 * g(u, v, 0, 0.59, 0.15, 0.04) -
      0.055 * g(u, v, 0, 0.675, 0.17, 0.034) +
      0.085 * g(u, v, 0, 0.84, 0.19, 0.09)
    z += f * Math.min(1, edge * 1.6)
  }
  if (v > 0.7 && Math.abs(u) < 0.34) {
    z = Math.max(
      z,
      0.2 * Math.sqrt(1 - (u / 0.34) ** 2) * smoothstep(0.7, 0.95, v),
    )
  }
  return z
}

function hairZ(u: number, v: number): number {
  const r = Math.hypot(u / 1.02, (v + 0.2) / 1.2)
  const out = Math.max(0, Math.abs(u) - halfW(Math.min(v, 0.9)) * 0.96)
  const m =
    smoothstep(1.18, 0.82, r) *
    Math.max(smoothstep(0, 0.12, out), smoothstep(-0.74, -0.98, v))
  return (
    m *
    (0.12 +
      0.05 * Math.sin(u * 13 + Math.sin(v * 5.2) * 2.6) +
      0.025 * Math.sin(v * 17 + u * 7))
  )
}

const H = (u: number, v: number) => Math.max(faceZ(u, v), hairZ(u, v))

function tone(u: number, v: number): number {
  let d = 0
  let hi = 0
  for (const s of [-1, 1]) {
    const a = (u * s - 0.3) / 0.19
    const b = (u * s - 0.29) / 0.135
    if (Math.abs(a) < 1.25) {
      d +=
        0.9 *
        Math.exp(-(((v - (-0.222 + 0.045 * a * a + 0.012 * a)) / 0.026) ** 2)) *
        smoothstep(1.25, 0.7, Math.abs(a))
    }
    if (Math.abs(b) < 1.15) {
      const fade = smoothstep(1.15, 0.8, Math.abs(b))
      d +=
        fade *
        (0.96 *
          Math.exp(-(((v - (-0.083 + 0.038 * b * b)) / 0.015) ** 2)) +
          0.5 *
            Math.exp(-(((v - (-0.022 - 0.026 * b * b)) / 0.011) ** 2)) +
          0.4 *
            Math.exp(-(((v - (-0.135 + 0.045 * b * b)) / 0.012) ** 2)))
    }
    const r = Math.hypot(u - s * 0.29, v + 0.05)
    d += 0.9 * smoothstep(0.05, 0.034, r)
    hi += g(u, v, s * 0.29 - 0.016, -0.064, 0.012, 0.012)
    d += 0.75 * g(u, v, s * 0.062, 0.322, 0.036, 0.016)
  }
  const m = u / 0.215
  if (Math.abs(m) < 1.1) {
    const fade = smoothstep(1.1, 0.82, Math.abs(m))
    const mid = 0.535 - 0.012 * Math.cos(m * Math.PI * 1.5) * (1 - m * m)
    d += fade * 0.97 * Math.exp(-(((v - mid) / 0.013) ** 2))
    const top =
      0.475 +
      0.052 * m * m -
      0.016 * Math.exp(-((m / 0.16) ** 2)) -
      0.012 * Math.exp(-(((Math.abs(m) - 0.34) / 0.2) ** 2))
    d += fade * (v > top && v < mid ? 0.38 : 0)
    d += fade * 0.45 * Math.exp(-(((v - (0.652 - 0.085 * m * m)) / 0.017) ** 2))
  }
  return Math.max(0.04, 1 - Math.min(0.96, d)) + hi * 0.9
}

const heatAt = (u: number, v: number) =>
  Math.min(
    1,
    0.98 * g(u, v, -0.3, -0.075, 0.17, 0.1) +
      0.72 * g(u, v, 0.31, -0.08, 0.14, 0.085) +
      0.82 * g(u, v, 0.04, 0.55, 0.19, 0.09) +
      0.95 * g(u, v, 0.5, 0.56, 0.09, 0.24) +
      0.62 * g(u, v, 0.34, 0.78, 0.14, 0.09) +
      0.38 * g(u, v, -0.12, -0.78, 0.32, 0.07),
  )

type Stop = readonly [number, readonly [number, number, number]]
const DARK_STOPS: readonly Stop[] = [
  [0, [122, 100, 214]],
  [0.22, [123, 35, 130]],
  [0.42, [200, 62, 115]],
  [0.62, [245, 119, 79]],
  [0.82, [253, 186, 92]],
  [1, [252, 243, 176]],
]
const LIGHT_STOPS: readonly Stop[] = [
  [0, [120, 104, 190]],
  [0.22, [105, 30, 125]],
  [0.42, [180, 40, 100]],
  [0.62, [215, 75, 35]],
  [0.82, [205, 115, 0]],
  [1, [150, 75, 0]],
]

function ramp(t: number, stops: readonly Stop[]): [number, number, number] {
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1]!
    const curr = stops[i]!
    if (t <= curr[0]) {
      const k = (t - prev[0]) / (curr[0] - prev[0])
      return [
        Math.round(prev[1][0] + (curr[1][0] - prev[1][0]) * k),
        Math.round(prev[1][1] + (curr[1][1] - prev[1][1]) * k),
        Math.round(prev[1][2] + (curr[1][2] - prev[1][2]) * k),
      ]
    }
  }
  const last = stops[stops.length - 1]!
  return [last[1][0], last[1][1], last[1][2]]
}

const U_BOUND = 1.12
const VT = -1.38
const VB = 1.34

export function ContourPortrait({
  mode = 'lens',
  strength = 0.85,
  arched = true,
  captionLeft = 'Illustrative specimen',
  captionRight = 'Move to examine',
  findings = [],
  interactive = true,
  className = '',
}: ContourPortraitProps) {
  const { theme } = useTheme()
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const findingRefs = useRef<(HTMLDivElement | null)[]>([])
  const modeRef = useRef(mode)
  const strengthRef = useRef(strength)
  modeRef.current = mode
  strengthRef.current = strength

  useEffect(() => {
    const host = hostRef.current
    const cv = canvasRef.current
    if (!host || !cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return

    const base = document.createElement('canvas')
    const hot = document.createElement('canvas')
    const calm =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let W = 0
    let Ht = 0
    let scale = 1
    let px = 0
    let py = 0
    let lastMove = -1e9
    let rafId = 0

    const sx = (u: number) => W / 2 + u * scale
    const sy = (v: number) => Ht / 2 + (v - (VT + VB) / 2) * scale

    function paint(target: HTMLCanvasElement, thermal: boolean) {
      if (!cv || !W || !Ht) return
      target.width = cv.width
      target.height = cv.height
      const c = target.getContext('2d')
      if (!c) return
      c.scale(cv.width / W, cv.height / Ht)
      const isLight = theme === 'light'
      const ink: readonly [number, number, number] = isLight
        ? [40, 28, 78]
        : [232, 224, 252]
      const rows = Math.round(Math.min(156, Math.max(104, Ht / 3.9)))
      const cols = 250
      const lift = 0.17
      c.lineCap = 'round'

      for (let r = 0; r <= rows; r++) {
        const v = VT + ((VB - VT) * r) / rows
        let ox = 0
        let oy = 0
        for (let i = 0; i <= cols; i++) {
          const u = -U_BOUND + (2 * U_BOUND * i) / cols
          const z = H(u, v)
          const x = sx(u)
          const y = sy(v - z * lift)
          if (i > 0) {
            const e = 0.012
            const dx = (H(u + e, v) - H(u - e, v)) / (2 * e)
            const dy = (H(u, v + e) - H(u, v - e)) / (2 * e)
            const n = Math.hypot(dx, dy, 1)
            const lam = Math.max(0, (dx * 0.55 + dy * 0.52 + 0.66) / n)
            const body = smoothstep(0, 0.09, z)
            const shade = isLight ? 1 - lam * 0.8 : lam
            const t = faceZ(u, v) > 0.02 ? tone(u, v) : 1
            const ton = isLight ? (t < 1 ? 1 + (1 - t) * 1.1 : 1) : t
            let a = (0.1 + 0.82 * Math.pow(shade, 1.35)) * body + 0.07 * (1 - body)
            let col: readonly [number, number, number] = ink
            let lw = 0.4 + 1.15 * shade * body
            a = Math.min(1, a * ton)
            lw *= isLight ? Math.min(1.6, ton) : 0.35 + 0.65 * Math.min(1.3, t)
            const edge = smoothstep(U_BOUND, U_BOUND * 0.62, Math.abs(u))
            if (thermal) {
              const h = Math.min(1, heatAt(u, v) * 1.18) * body
              const keep = Math.min(1, ton + (1 - Math.min(1, ton)) * h)
              col = ramp(h, isLight ? LIGHT_STOPS : DARK_STOPS)
              a = Math.min(1, (0.2 + 0.42 * shade) * keep + h * 1.3) * (body * 0.94 + 0.06)
              lw = 0.5 + Math.max(1.9 * Math.pow(h, 0.8), 0.75 * shade * keep)
            }
            c.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(a * edge).toFixed(3)})`
            c.lineWidth = lw * Math.max(0.75, scale / 240)
            c.beginPath()
            c.moveTo(ox, oy)
            c.lineTo(x, y)
            c.stroke()
          }
          ox = x
          oy = y
        }
      }
    }

    function draw(t: number) {
      if (!W || !cv || !ctx) return
      const d = cv.width / W
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.drawImage(base, 0, 0)

      let lx = sx(-0.24)
      let ly = sy(-0.05)
      const R = Math.min(W, Ht) * 0.2
      const activeMode = modeRef.current
      const activeStrength = strengthRef.current

      if (activeMode === 'heat') {
        ctx.globalAlpha = activeStrength
        ctx.drawImage(hot, 0, 0)
        ctx.globalAlpha = 1
      } else if (activeMode === 'lens') {
        if (t - lastMove < 2600) {
          lx = px
          ly = py
        } else if (!calm) {
          lx = sx(0.38 * Math.sin(t / 2300))
          ly = sy(0.22 + 0.52 * Math.sin(t / 3400 - 1.1))
        }
        ctx.save()
        ctx.scale(d, d)
        ctx.beginPath()
        ctx.arc(lx, ly, R, 0, Math.PI * 2)
        ctx.clip()
        ctx.clearRect(lx - R, ly - R, 2 * R, 2 * R)
        ctx.fillStyle = 'rgba(120,70,190,0.10)'
        ctx.fillRect(lx - R, ly - R, 2 * R, 2 * R)
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalAlpha = activeStrength < 0.15 ? 0.15 : 1
        ctx.drawImage(hot, 0, 0)
        ctx.restore()
        ctx.globalAlpha = 1

        ctx.save()
        ctx.scale(d, d)
        const inkColor = getComputedStyle(document.documentElement)
          .getPropertyValue('--ink')
          .trim()
        ctx.strokeStyle = inkColor || '#F1EDF7'
        ctx.globalAlpha = 0.7
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(lx, ly, R, 0, Math.PI * 2)
        ctx.stroke()
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2
          ctx.beginPath()
          ctx.moveTo(lx + Math.cos(a) * (R - 7), ly + Math.sin(a) * (R - 7))
          ctx.lineTo(lx + Math.cos(a) * (R + 7), ly + Math.sin(a) * (R + 7))
          ctx.stroke()
        }
        ctx.restore()
      }

      findings.forEach((f, idx) => {
        const el = findingRefs.current[idx]
        if (!el) return
        const mx = sx(f.x)
        const my = sy(f.y - H(f.x, f.y) * 0.17)
        el.style.left = `${mx}px`
        el.style.top = `${my}px`
        el.style.opacity =
          activeMode === 'heat'
            ? activeStrength > 0.3
              ? '1'
              : '0'
            : activeMode === 'lens' && Math.hypot(mx - lx, my - ly) < R * 0.8
              ? '1'
              : '0'
      })
    }

    function resize() {
      if (!host || !cv) return
      const b = host.getBoundingClientRect()
      if (!b.width) return
      W = b.width
      Ht = b.height
      const d = Math.min(2, window.devicePixelRatio || 1)
      cv.width = W * d
      cv.height = Ht * d
      scale = Math.max(W / (2 * U_BOUND), Ht / (VB - VT)) * 0.98
      paint(base, false)
      paint(hot, true)
      draw(performance.now())
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!interactive || !host) return
      const b = host.getBoundingClientRect()
      px = e.clientX - b.left
      py = e.clientY - b.top
      lastMove = performance.now()
      if (calm) draw(lastMove)
    }

    host.addEventListener('pointermove', onPointerMove)
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    const tick = (t: number) => {
      if (!calm && modeRef.current === 'lens') {
        draw(t)
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      host.removeEventListener('pointermove', onPointerMove)
    }
  }, [theme, findings, interactive])

  return (
    <div
      ref={hostRef}
      className={`specimen-frame ${arched ? '' : 'square-frame'} ${className}`}
      style={interactive ? { cursor: 'crosshair' } : undefined}
    >
      <canvas
        ref={canvasRef}
        aria-label="Contour portrait. Move the pointer to reveal manipulation evidence under a lens."
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
      />
      {findings.map((f, idx) => (
        <div
          key={f.label}
          ref={(el) => {
            findingRefs.current[idx] = el
          }}
          style={{
            position: 'absolute',
            pointerEvents: 'none',
            transform: 'translate(-50%, -50%)',
            transition: 'opacity 0.25s',
            opacity: 0,
          }}
        >
          <span
            style={{
              position: 'absolute',
              left: f.flip ? 'auto' : 14,
              right: f.flip ? 14 : 'auto',
              top: -11,
              whiteSpace: 'nowrap',
              font: '500 11px var(--mono)',
              padding: '4px 9px',
              borderRadius: 6,
              background: 'rgba(10, 8, 20, 0.86)',
              color: '#FFF4EC',
              border: '1px solid rgba(255, 180, 140, 0.4)',
            }}
          >
            {f.label}
          </span>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              width: 9,
              height: 9,
              margin: '-4.5px',
              border: '1.5px solid #FFF4EC',
              borderRadius: '50%',
              boxShadow: '0 0 0 3px rgba(10, 8, 20, 0.5)',
            }}
          />
        </div>
      ))}
      <div
        className="note"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          display: 'flex',
          justifyContent: 'space-between',
          gap: 10,
          padding: '28px 18px 14px',
          background: 'linear-gradient(transparent, var(--bg-2) 75%)',
          pointerEvents: 'none',
        }}
      >
        <span>{captionLeft}</span>
        <span>{captionRight}</span>
      </div>
    </div>
  )
}
