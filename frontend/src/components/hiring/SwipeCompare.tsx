import { useState } from 'react'

export function SwipeCompare({
  srcA,
  srcB,
  labelA,
  labelB,
}: {
  srcA: string
  srcB: string
  labelA: string
  labelB: string
}) {
  const [split, setSplit] = useState(50)

  return (
    <div>
      <div
        style={{
          position: 'relative',
          height: 360,
          borderRadius: 16,
          overflow: 'hidden',
          border: '1px solid var(--line)',
          background: 'var(--bg-2)',
          userSelect: 'none',
        }}
      >
        <img
          src={srcB}
          alt={labelB}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: `inset(0 ${100 - split}% 0 0)`,
          }}
        >
          <img
            src={srcA}
            alt={labelA}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </div>
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${split}%`,
            width: 2,
            background: 'var(--nacre)',
          }}
        />
        <span className="note" style={{ position: 'absolute', left: 12, bottom: 10, background: 'rgba(10,10,18,0.75)', padding: '3px 8px', borderRadius: 6, color: '#fff' }}>
          {labelA}
        </span>
        <span className="note" style={{ position: 'absolute', right: 12, bottom: 10, background: 'rgba(10,10,18,0.75)', padding: '3px 8px', borderRadius: 6, color: '#fff' }}>
          {labelB}
        </span>
      </div>

      <label style={{ display: 'block', marginTop: 12 }}>
        <span className="note">Swipe divider ({split}%)</span>
        <input
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          style={{ width: '100%', accentColor: '#CDBBFF' }}
        />
      </label>
    </div>
  )
}
