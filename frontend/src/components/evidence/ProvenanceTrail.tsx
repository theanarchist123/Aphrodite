import { useState } from 'react'
import { Panel } from '@/components/ui/Panel'
import type { MetadataReport } from '@/lib/types'

export function ProvenanceTrail({ metadata }: { metadata: MetadataReport }) {
  const [showRaw, setShowRaw] = useState(false)
  const gpsField = metadata.fields.find(
    (f) => f.id === 'meta-gps' && f.value !== 'not present',
  )

  return (
    <Panel
      id="p-meta"
      title="File metadata & provenance"
      right={
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="note">
            {metadata.anomaly_count} {metadata.anomaly_count === 1 ? 'anomaly' : 'anomalies'}
          </span>
          <button
            type="button"
            className="aph-btn"
            style={{ padding: '5px 12px', fontSize: 12 }}
            onClick={() => setShowRaw((s) => !s)}
          >
            {showRaw ? 'Provenance trail' : 'Raw fields'}
          </button>
        </div>
      }
    >
      {gpsField && (
        <div
          style={{
            marginBottom: 16,
            padding: '10px 14px',
            borderRadius: 12,
            border: '1px solid var(--line-2)',
            background: 'var(--bg-2)',
            font: '12px var(--mono)',
          }}
        >
          GPS Coordinate Plate: {gpsField.value} · Privacy note
        </div>
      )}

      {!showRaw && metadata.timeline.length > 0 ? (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {metadata.timeline.map((step, i) => (
            <li
              key={`${step.label}-${i}`}
              style={{
                position: 'relative',
                paddingLeft: 24,
                paddingBottom: i === metadata.timeline.length - 1 ? 0 : 18,
                borderLeft: step.gap_before
                  ? '1px dashed var(--high)'
                  : '1px solid var(--line-2)',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: -5,
                  top: 5,
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: step.gap_before ? 'var(--high)' : 'var(--accent)',
                }}
              />
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {step.label}
                {step.gap_before && (
                  <span className="note" style={{ color: 'var(--high)', marginLeft: 8 }}>
                    gap in provenance
                  </span>
                )}
              </div>
              <div className="note">
                {step.at ? `${step.at} · ` : ''}
                {step.detail}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                  Field
                </th>
                <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                  Value
                </th>
                <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                  Reading
                </th>
              </tr>
            </thead>
            <tbody>
              {metadata.fields.map((f) => (
                <tr
                  key={f.id}
                  data-evidence-id={f.id}
                  style={{ color: f.status === 'anomaly' ? 'var(--high)' : undefined }}
                >
                  <td style={{ padding: '12px 14px 12px 0', borderBottom: '1px solid var(--line)' }}>
                    {f.key}
                  </td>
                  <td style={{ padding: '12px 14px 12px 0', borderBottom: '1px solid var(--line)', font: '12.5px var(--mono)' }}>
                    {f.value}
                  </td>
                  <td style={{ padding: '12px 14px 12px 0', borderBottom: '1px solid var(--line)' }}>
                    {f.status === 'anomaly' ? `⚠ ${f.reading}` : f.reading}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
