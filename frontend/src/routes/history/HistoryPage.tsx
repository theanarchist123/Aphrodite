import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Panel } from '@/components/ui/Panel'
import { TierBadge, type RiskTier } from '@/components/ui/TierBadge'
import { fetchHistory, mediaUrl } from '@/lib/api'
import type { HistoryItem } from '@/lib/types'
import { SAMPLE_HISTORY_ITEMS } from '@/mocks/fixtures'

const TIER_FILTERS = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const

const MEDIA_GLYPH: Record<string, string> = {
  image: 'IMG',
  audio: 'AUD',
  video: 'VID',
}

export function HistoryPage() {
  const navigate = useNavigate()
  const [tier, setTier] = useState<string>('ALL')
  const [media, setMedia] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState<'table' | 'wall'>('table')

  const { data, isLoading, isError } = useQuery({
    queryKey: ['history', tier, media, query],
    queryFn: () => fetchHistory({ tier, media, q: query, limit: 48 }),
  })

  const items: HistoryItem[] = isError
    ? SAMPLE_HISTORY_ITEMS.filter(
        (it) =>
          (tier === 'ALL' || it.risk_tier === tier) &&
          (media === 'all' || it.media_type === media) &&
          (`${it.filename} ${it.case_number}`).toLowerCase().includes(query.toLowerCase()),
      )
    : data?.items ?? []

  return (
    <div className="aph-rise">
      <div
        style={{
          padding: '24px 0 28px',
          display: 'flex',
          justifyContent: 'space-between',
          gap: 20,
          alignItems: 'end',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div className="eyebrow">
            Scan archive {isError ? '· sample fallback (API offline)' : ''}
          </div>
          <h1
            style={{
              font: '400 clamp(42px, 5.6vw, 72px)/1 var(--serif)',
              letterSpacing: '-0.02em',
              marginTop: 10,
            }}
          >
            Every case, on record.
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="aph-btn"
            style={{
              padding: '7px 14px',
              fontSize: 13,
              background: viewMode === 'table' ? 'var(--ink)' : 'transparent',
              color: viewMode === 'table' ? 'var(--bg)' : 'var(--ink)',
            }}
            onClick={() => setViewMode('table')}
          >
            Table
          </button>
          <button
            type="button"
            className="aph-btn"
            style={{
              padding: '7px 14px',
              fontSize: 13,
              background: viewMode === 'wall' ? 'var(--ink)' : 'transparent',
              color: viewMode === 'wall' ? 'var(--bg)' : 'var(--ink)',
            }}
            onClick={() => setViewMode('wall')}
          >
            Specimen wall
          </button>
        </div>
      </div>

      <Panel>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
          {TIER_FILTERS.map((t) => {
            const active = tier === t
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() => setTier(t)}
                style={{
                  border: '1px solid var(--line-2)',
                  background: active ? 'var(--ink)' : 'none',
                  borderColor: active ? 'var(--ink)' : 'var(--line-2)',
                  color: active ? 'var(--bg)' : 'var(--ink-2)',
                  fontWeight: active ? 600 : 400,
                  borderRadius: 999,
                  padding: '7px 14px',
                  fontSize: 13,
                }}
              >
                {t === 'ALL' ? 'All tiers' : t[0] + t.slice(1).toLowerCase()}
              </button>
            )
          })}

          <select
            aria-label="Filter by media type"
            value={media}
            onChange={(e) => setMedia(e.target.value)}
            style={{
              background: 'var(--bg-2)',
              border: '1px solid var(--line-2)',
              borderRadius: 999,
              padding: '7px 14px',
              fontSize: 13,
            }}
          >
            <option value="all">All media</option>
            <option value="image">Image</option>
            <option value="audio">Audio</option>
            <option value="video">Video</option>
          </select>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search file or case"
            aria-label="Search file or case"
            style={{
              marginLeft: 'auto',
              background: 'var(--panel-2)',
              border: '1px solid var(--line)',
              borderRadius: 999,
              padding: '8px 18px',
              width: 240,
              maxWidth: '100%',
            }}
          />
        </div>

        {isLoading ? (
          <p className="note" style={{ padding: '24px 0' }}>
            Loading archive…
          </p>
        ) : !items.length ? (
          <div style={{ padding: '34px 0', textAlign: 'center', color: 'var(--ink-2)' }}>
            <p>No recorded scans match your filters.</p>
            <Link className="aph-btn" to="/" style={{ marginTop: 12 }}>
              Examine media →
            </Link>
          </div>
        ) : viewMode === 'table' ? (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                    Media
                  </th>
                  <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                    Case
                  </th>
                  <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                    Verdict
                  </th>
                  <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                    Score
                  </th>
                  <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                    Risk tier
                  </th>
                  <th style={{ textAlign: 'left', font: '500 11px var(--mono)', color: 'var(--ink-3)', padding: '0 14px 12px 0', borderBottom: '1px solid var(--line-2)' }}>
                    Scanned
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr
                    key={row.id}
                    tabIndex={0}
                    onClick={() => navigate(`/scan/${row.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') navigate(`/scan/${row.id}`)
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <td style={{ padding: '13px 14px 13px 0', borderBottom: '1px solid var(--line)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            border: '1px solid var(--line-2)',
                            display: 'grid',
                            placeItems: 'center',
                            font: '500 10px var(--mono)',
                            color: 'var(--ink-2)',
                            flex: 'none',
                          }}
                        >
                          {MEDIA_GLYPH[row.media_type] ?? 'MED'}
                        </span>
                        <span>{row.filename}</span>
                      </div>
                    </td>
                    <td style={{ padding: '13px 14px 13px 0', borderBottom: '1px solid var(--line)', font: '12.5px var(--mono)' }}>
                      {row.case_number}
                    </td>
                    <td style={{ padding: '13px 14px 13px 0', borderBottom: '1px solid var(--line)' }}>
                      {row.verdict ?? 'Complete'}
                    </td>
                    <td style={{ padding: '13px 14px 13px 0', borderBottom: '1px solid var(--line)', font: '12.5px var(--mono)' }}>
                      {row.fused_score ?? '—'}
                    </td>
                    <td style={{ padding: '13px 14px 13px 0', borderBottom: '1px solid var(--line)' }}>
                      <TierBadge tier={(row.risk_tier as RiskTier) ?? 'LOW'} />
                    </td>
                    <td style={{ padding: '13px 14px 13px 0', borderBottom: '1px solid var(--line)', font: '12.5px var(--mono)' }}>
                      {new Date(row.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
              gap: 16,
            }}
          >
            {items.map((item) => {
              const t = (item.risk_tier as RiskTier) ?? 'LOW'
              return (
                <button
                  key={item.id}
                  type="button"
                  className={t}
                  onClick={() => navigate(`/scan/${item.id}`)}
                  style={{
                    textAlign: 'left',
                    borderRadius: 16,
                    padding: 10,
                    background: 'var(--bg-2)',
                    border: '1.5px solid color-mix(in srgb, var(--c) 55%, transparent)',
                  }}
                >
                  <div
                    style={{
                      height: 136,
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: 'var(--panel)',
                      display: 'grid',
                      placeItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    {!isError && (item.media_type === 'image' || item.media_type === 'video') ? (
                      <img
                        src={mediaUrl(item.id, 'thumb')}
                        alt={item.filename}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <span className="note">{MEDIA_GLYPH[item.media_type] ?? 'MEDIA'}</span>
                    )}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.filename}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                    <span className="note">{item.case_number}</span>
                    <TierBadge tier={t} />
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </Panel>
    </div>
  )
}
