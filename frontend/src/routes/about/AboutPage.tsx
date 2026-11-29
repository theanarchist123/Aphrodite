import { Panel } from '@/components/ui/Panel'
import { TierBadge } from '@/components/ui/TierBadge'

export function AboutPage() {
  return (
    <div className="aph-rise">
      <div style={{ padding: '24px 0 28px' }}>
        <div className="eyebrow">Method and limits</div>
        <h1 style={{ font: '400 clamp(42px, 5.6vw, 72px)/1 var(--serif)', marginTop: 10 }}>
          Pearl, ink and evidence.
        </h1>
      </div>

      <div style={{ display: 'grid', gap: 16 }}>
        <Panel title="Honest model limits">
          <p style={{ color: 'var(--ink-2)', maxWidth: '68ch' }}>
            Aphrodite scores reflect model likelihood, not certainty. Grad-CAM overlays highlight regions that influenced the vision model — they are visual attention clues, not cryptographic proof.
          </p>
          <p style={{ color: 'var(--ink-2)', maxWidth: '68ch', marginTop: 12 }}>
            Two models examine each picture. An EfficientNetV2 model trained on GAN-era face datasets looks for those fakes. A second open model looks for images from modern AI generators. Only the first produces a heatmap. New generators and subtle face swaps can get past both, so a LOW result never proves that media is authentic.
          </p>
        </Panel>

        <Panel title="Risk tiers">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <TierBadge tier="LOW" />
            <TierBadge tier="MEDIUM" />
            <TierBadge tier="HIGH" />
            <TierBadge tier="CRITICAL" />
          </div>
        </Panel>
      </div>
    </div>
  )
}
