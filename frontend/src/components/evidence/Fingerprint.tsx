import { Panel } from '@/components/ui/Panel'
import type { MediaInfo } from '@/lib/types'

export function Fingerprint({
  media,
  createdAt,
}: {
  media: MediaInfo
  createdAt: string
}) {
  return (
    <Panel title="Evidence fingerprint" note="Chain-of-custody plate">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 12,
          font: '12px/1.6 var(--mono)',
          color: 'var(--ink-2)',
        }}
      >
        <div>
          <div className="eyebrow">SHA-256</div>
          <div style={{ wordBreak: 'break-all' }}>{media.sha256}</div>
        </div>
        <div>
          <div className="eyebrow">Size & MIME</div>
          <div>
            {media.size_bytes.toLocaleString()} bytes · {media.mime}
          </div>
        </div>
        <div>
          <div className="eyebrow">Received</div>
          <div>{new Date(createdAt).toLocaleString()}</div>
        </div>
      </div>
    </Panel>
  )
}
