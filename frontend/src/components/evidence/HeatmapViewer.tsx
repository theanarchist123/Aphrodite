import { useRef, useState } from 'react'
import { ContourPortrait } from '@/components/brand/ContourPortrait'
import type { RegionScore } from '@/lib/types'

export type HeatmapLayerMode = 'surface' | 'heat' | 'lens'

export function HeatmapViewer({
  imageSrc,
  heatmapSrc,
  regions,
  captionLeft = 'Primary frame',
  captionRight = 'Grad-CAM attention',
  isSample = false,
  faceFound = true,
  unavailableNote = null,
  aspectRatio = '4 / 5',
}: {
  imageSrc?: string
  heatmapSrc?: string
  regions: RegionScore[]
  captionLeft?: string
  captionRight?: string
  isSample?: boolean
  faceFound?: boolean
  /** Set when there is no heatmap. The image is then shown without evidence layers. */
  unavailableNote?: string | null
  /** Must match the media, so overlay anchors line up with the picture. */
  aspectRatio?: string
}) {
  const [selectedMode, setMode] = useState<HeatmapLayerMode>('heat')
  const noHeatmap = Boolean(unavailableNote) && !isSample
  const mode: HeatmapLayerMode = noHeatmap ? 'surface' : selectedMode
  const [strength, setStrength] = useState(85)
  const [lensPos, setLensPos] = useState<{ x: number; y: number }>({ x: 50, y: 45 })
  const [imgFailed, setImgFailed] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const handlePointer = (clientX: number, clientY: number) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100))
    setLensPos({ x, y })
  }

  const useContourFallback = isSample || !imageSrc || imgFailed

  return (
    <div className="aph-panel" style={{ position: 'sticky', top: 90 }}>
      <div
        role="group"
        aria-label="Evidence layer"
        hidden={noHeatmap}
        style={{
          display: noHeatmap ? 'none' : 'flex',
          gap: 4,
          background: 'var(--bg-2)',
          border: '1px solid var(--line)',
          borderRadius: 999,
          padding: 4,
          marginBottom: 12,
        }}
      >
        {(['surface', 'heat', 'lens'] as HeatmapLayerMode[]).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            style={{
              flex: 1,
              border: 0,
              background: mode === m ? 'var(--ink)' : 'transparent',
              color: mode === m ? 'var(--bg)' : 'var(--ink-2)',
              fontWeight: mode === m ? 600 : 400,
              borderRadius: 999,
              padding: 8,
              fontSize: 13,
              textTransform: 'capitalize',
            }}
          >
            {m === 'heat' ? 'Heatmap' : m}
          </button>
        ))}
      </div>

      {!faceFound && (
        <div className="note" style={{ marginBottom: 10, color: 'var(--med)' }}>
          No face detected. The detectors were trained mainly on faces, so treat the result with
          extra caution.
        </div>
      )}

      {useContourFallback ? (
        <ContourPortrait
          mode={mode}
          strength={strength / 100}
          arched={false}
          captionLeft={captionLeft}
          captionRight={isSample ? 'Illustrative specimen' : captionRight}
          findings={regions.slice(0, 3).map((r, i) => ({
            label: `${r.name} ${r.score.toFixed(2)}`,
            x: (r.anchor[0] - 0.5) * 1.4,
            y: (r.anchor[1] - 0.5) * 1.6,
            flip: i === 2,
          }))}
        />
      ) : (
        <div
          ref={containerRef}
          className="specimen-frame square-frame"
          onPointerMove={(e) => handlePointer(e.clientX, e.clientY)}
          onTouchMove={(e) => {
            const touch = e.touches[0]
            if (touch) handlePointer(touch.clientX, touch.clientY)
          }}
          style={{
            aspectRatio,
            cursor: mode === 'lens' ? 'crosshair' : 'default',
            userSelect: 'none',
          }}
        >
          <img
            src={imageSrc}
            alt="Examined subject"
            onError={() => setImgFailed(true)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
            }}
          />

          {heatmapSrc && mode !== 'surface' && (
            <img
              key={heatmapSrc}
              src={heatmapSrc}
              alt="Grad-CAM model attention overlay"
              // Unflagged video frames have no heatmap: hide rather than show a broken image
              onError={(e) => {
                e.currentTarget.hidden = true
              }}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                opacity: mode === 'heat' ? strength / 100 : Math.max(0.25, strength / 100),
                clipPath:
                  mode === 'lens'
                    ? `circle(22% at ${lensPos.x}% ${lensPos.y}%)`
                    : undefined,
                pointerEvents: 'none',
              }}
            />
          )}

          {mode !== 'surface' &&
            regions.map((reg) => (
              <div
                key={reg.name}
                data-evidence-id={`region-${reg.name}`}
                style={{
                  position: 'absolute',
                  left: `${reg.anchor[0] * 100}%`,
                  top: `${reg.anchor[1] * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: 'none',
                  opacity: mode === 'heat' && strength < 20 ? 0 : 1,
                }}
              >
                <span
                  style={{
                    font: '500 11px var(--mono)',
                    padding: '4px 9px',
                    borderRadius: 6,
                    background: 'rgba(10, 8, 20, 0.86)',
                    color: '#FFF4EC',
                    border: '1px solid rgba(255, 180, 140, 0.45)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {reg.name} {reg.score.toFixed(2)}
                </span>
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
              background: 'linear-gradient(transparent, var(--bg-2) 78%)',
              pointerEvents: 'none',
            }}
          >
            <span>{captionLeft}</span>
            <span>{noHeatmap ? 'Original media' : captionRight}</span>
          </div>
        </div>
      )}

      {noHeatmap ? (
        <p
          role="note"
          style={{
            margin: '14px 0 0',
            padding: '12px 14px',
            border: '1px dashed var(--line-2)',
            borderRadius: 12,
            fontSize: 13,
            color: 'var(--ink-2)',
          }}
        >
          {unavailableNote}
        </p>
      ) : (
        <>
      <div style={{ marginTop: 16 }}>
        <label
          htmlFor="heatRange"
          style={{ display: 'flex', justifyContent: 'space-between', font: '12px var(--mono)', color: 'var(--ink-2)' }}
        >
          <span>Heatmap strength</span>
          <span>{strength}%</span>
        </label>
        <input
          id="heatRange"
          type="range"
          min={0}
          max={100}
          value={strength}
          onChange={(e) => setStrength(Number(e.target.value))}
          style={{ width: '100%', accentColor: '#B79CFF', marginTop: 8 }}
        />
      </div>

      <div style={{ height: 6, borderRadius: 6, background: 'var(--heat)', marginTop: 14 }} />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          font: '11px var(--mono)',
          color: 'var(--ink-3)',
          marginTop: 5,
        }}
      >
        <span>low model attention</span>
        <span>high</span>
      </div>
        </>
      )}
    </div>
  )
}
