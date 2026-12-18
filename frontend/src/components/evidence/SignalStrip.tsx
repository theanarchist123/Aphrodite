import type { ScanReport } from '@/lib/types'

export function SignalStrip({ report }: { report: ScanReport }) {
  const facePct = report.face?.score != null ? Math.round(report.face.score * 100) : null
  const voicePct = report.voice?.score != null ? Math.round(report.voice.score * 100) : null
  const scamHits = report.scam
    ? Object.values(report.scam.categories).reduce((a, b) => a + b, 0)
    : 0
  const metaAnomalies = report.metadata?.anomaly_count ?? 0

  const faceTier =
    facePct == null ? 'LOW' : facePct >= 80 ? 'CRITICAL' : facePct >= 55 ? 'HIGH' : facePct >= 30 ? 'MEDIUM' : 'LOW'
  const voiceTier =
    voicePct == null ? 'LOW' : voicePct >= 80 ? 'CRITICAL' : voicePct >= 55 ? 'HIGH' : voicePct >= 30 ? 'MEDIUM' : 'LOW'
  const scamTier =
    scamHits >= 3 ? 'CRITICAL' : scamHits >= 1 ? 'HIGH' : 'LOW'
  const metaTier =
    metaAnomalies >= 3 ? 'HIGH' : metaAnomalies >= 1 ? 'MEDIUM' : 'LOW'

  const cards = [
    {
      label: 'Visual',
      tier: faceTier,
      value: facePct == null ? 'n/a' : facePct >= 100 ? '>99%' : `${facePct}%`,
      pct: facePct ?? 0,
      note:
        report.face?.status === 'unavailable'
          ? 'Visual scoring unavailable.'
          : report.face?.status === 'no_face'
          ? 'No face detected. Treat this score with extra caution.'
          : report.face?.frames.length
            ? `${report.face.frames.filter((f) => f.score != null && f.score >= 0.5).length} of ${report.face.frames.length} key frames flagged.`
            : facePct != null
              ? 'Strongest result from the visual examiners.'
              : 'No visual track in this file.',
    },
    {
      label: 'Voice',
      tier: voiceTier,
      value: voicePct != null ? `${voicePct}%` : 'n/a',
      pct: voicePct ?? 0,
      note:
        report.voice?.status === 'unavailable'
          ? report.voice.reason ?? 'Audio track unavailable.'
          : voicePct != null
            ? `Scored across ${report.voice?.windows.length || 1} window(s).`
            : 'No audio track in this file.',
    },
    {
      label: 'Scam language',
      tier: scamTier,
      value: report.transcript?.status === 'unavailable' ? 'n/a' : String(scamHits),
      pct: Math.round((report.scam?.score ?? 0) * 100),
      note: report.transcript?.status === 'unavailable'
        ? 'No transcript available for scam checks.'
        : scamHits
        ? 'Social-engineering phrases flagged in transcript.'
        : 'No pressure phrases detected.',
    },
    {
      label: 'Metadata',
      tier: metaTier,
      value: String(metaAnomalies),
      pct: Math.min(100, metaAnomalies * 28),
      note: metaAnomalies
        ? 'Anomalies in the file provenance record.'
        : 'No hard editor anomalies found.',
    },
  ]

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        borderBottom: '1px solid var(--line)',
      }}
    >
      {cards.map((c, idx) => (
        <div
          key={c.label}
          className={c.tier}
          style={{
            padding: idx === 0 ? '20px 22px 22px 0' : '20px 22px 22px 22px',
            borderLeft: idx === 0 ? undefined : '1px solid var(--line)',
          }}
        >
          <div className="eyebrow">{c.label}</div>
          <div style={{ font: '400 38px/1.15 var(--serif)', margin: '6px 0' }}>{c.value}</div>
          <div style={{ height: 3, background: 'var(--line)', borderRadius: 3, overflow: 'hidden' }}>
            <span
              style={{
                display: 'block',
                height: '100%',
                width: `${c.pct}%`,
                background: 'var(--c)',
              }}
            />
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 10, marginBottom: 0 }}>
            {c.note}
          </p>
        </div>
      ))}
    </div>
  )
}
