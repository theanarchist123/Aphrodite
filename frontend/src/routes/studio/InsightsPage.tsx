import { useState } from 'react'
import { CountUp, GrowBar } from '@/components/ui/Motion'
import { Segmented } from '@/components/ui/Segmented'
import { humanize } from '@/lib/format'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { Panel } from '@/components/ui/Panel'
import { fetchStudioInsights, type StudioInsightsResponse } from '@/lib/studio-api'
import { useStudioAuth } from '@/lib/studio-auth'

const SAMPLE_INSIGHTS: StudioInsightsResponse = {
  days: 90,
  tiles: {
    cases_open: 6,
    median_days_to_decision: 4.5,
    doubts_open: 2,
    doubts_resolved_30d: 4,
  },
  delta_funnel: [
    { stage: 'Invited', count: 28, pct_of_invited: 100 },
    { stage: 'Proof Room', count: 24, pct_of_invited: 85.7 },
    { stage: 'Interview', count: 16, pct_of_invited: 57.1 },
    { stage: 'Decision', count: 9, pct_of_invited: 32.1 },
    { stage: 'Offer', count: 5, pct_of_invited: 17.9 },
    { stage: 'Hired', count: 4, pct_of_invited: 14.3 },
  ],
  sensor_report_card: [
    {
      sensor: 'voice_matcher',
      total_doubts: 11,
      resolved: 5,
      dismissed: 5,
      unresolved: 1,
      dismissal_rate: 0.455,
      false_alarm_warning: true,
    },
    {
      sensor: 'face_matcher',
      total_doubts: 8,
      resolved: 6,
      dismissed: 1,
      unresolved: 1,
      dismissal_rate: 0.125,
      false_alarm_warning: false,
    },
  ],
  fairness_lens: {
    min_group_size: 20,
    suppressed_groups_count: 2,
    groups: [
      {
        dimension: 'device',
        group: 'laptop_webcam',
        cases_count: 24,
        doubt_rate: 0.125,
        dismissal_rate: 0.33,
      },
    ],
  },
  burden: {
    roles: [
      { role_id: 'role_be', role_title: 'Backend Engineer', median_minutes: 14 },
      { role_id: 'role_pd', role_title: 'Product Designer', median_minutes: 12 },
    ],
    proof_room_dropoff_pct: 14.3,
  },
}

export function InsightsPage() {
  const { sampleMode } = useStudioAuth()
  const [days, setDays] = useState<number>(90)

  const query = useQuery({
    queryKey: ['studio-insights', days, sampleMode],
    queryFn: async () => (sampleMode ? SAMPLE_INSIGHTS : fetchStudioInsights(days)),
  })

  if (query.isLoading || !query.data) {
    return (
      <div className="wrap py-12 text-center font-mono text-xs text-[var(--ink-3)]">
        Compiling Studio Insights…
      </div>
    )
  }

  const d = query.data

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="eyebrow">Insights</div>
          <h1 className="mt-2">
            How hiring is going, <span className="italic text-[var(--ink-3)]">and how far to trust the sensors.</span>
          </h1>
        </div>
        <Segmented
          label="Time window"
          value={days}
          onChange={setDays}
          options={[30, 90, 180].map((w) => ({ value: w, label: `${w} days` }))}
        />
      </div>

      {/* Stat Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Cases Open', val: d.tiles.cases_open },
          { label: 'Median Days to Decision', val: `${d.tiles.median_days_to_decision}d` },
          { label: 'Doubts Open', val: d.tiles.doubts_open },
          { label: 'Doubts Resolved (30d)', val: d.tiles.doubts_resolved_30d },
        ].map((t) => (
          <div key={t.label} className="aph-panel aph-lift !p-5">
            <div className="text-[12.5px] text-[var(--ink-2)]">{t.label}</div>
            <CountUp value={t.val} className="mt-3 block font-serif text-[48px] leading-none" />
          </div>
        ))}
      </div>

      {/* 1. The Delta Funnel */}
      <Panel title="The Delta" note="Stage-by-stage progression across roles">
        <div className="flex flex-col gap-2.5">
          {d.delta_funnel.map((st) => (
            <div key={st.stage} className="grid grid-cols-12 items-center gap-3 text-xs">
              <span className="col-span-3 text-[13.5px] font-medium text-[var(--ink)]">{st.stage}</span>
              <div className="col-span-7 h-3.5 rounded-full bg-[var(--panel-3)] overflow-hidden">
                <GrowBar
                  pct={Math.max(4, st.pct_of_invited)}
                  className="h-full rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-2))]"
                />
              </div>
              <span className="col-span-2 text-right text-[13px] text-[var(--ink-2)]">
                <span className="font-medium text-[var(--ink)]">{st.count}</span> · {st.pct_of_invited}%
              </span>
            </div>
          ))}
        </div>
      </Panel>

      {/* 2. Sensor Report Card */}
      <Panel
        title="Sensor Report Card"
        note="Sensors are graded by human outcomes; >40% dismissal flags false-alarm noise"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {d.sensor_report_card.length === 0 ? (
            <p className="text-sm text-[var(--ink-2)]">No sensor events recorded in this window.</p>
          ) : (
            d.sensor_report_card.map((s) => (
              <div
                key={s.sensor}
                className={`aph-lift rounded-2xl border p-5 flex flex-col gap-3 ${
                  s.false_alarm_warning
                    ? 'border-[color-mix(in_srgb,var(--med)_45%,transparent)] bg-[color-mix(in_srgb,var(--med)_7%,var(--panel))]'
                    : 'border-[var(--line)] bg-[var(--panel)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif text-[24px] leading-none">{humanize(s.sensor)}</span>
                  {s.false_alarm_warning ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--med)]">
                      <AlertTriangle className="w-3.5 h-3.5" /> High false alarms (&gt;40% dismissed)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--low)]">
                      <ShieldCheck className="w-3.5 h-3.5" /> Calibrated
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-baseline justify-between text-[12.5px] text-[var(--ink-2)]">
                    <span>Dismissed by reviewers</span>
                    <span className="font-medium text-[var(--ink)]">{Math.round(s.dismissal_rate * 100)}%</span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-[var(--panel-3)] overflow-hidden">
                    <GrowBar
                      pct={Math.max(3, Math.round(s.dismissal_rate * 100))}
                      className={`h-full rounded-full ${s.false_alarm_warning ? 'bg-[var(--med)]' : 'bg-[var(--low)]'}`}
                    />
                  </div>
                  <div className="mt-2 text-[12px] text-[var(--ink-3)]">
                    {s.resolved} resolved · {s.dismissed} dismissed · {s.unresolved} unresolved
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 3. Fairness Lens */}
        <Panel
          title="Fairness Lens"
          note={`Groups with < ${d.fairness_lens.min_group_size} cases are suppressed (${d.fairness_lens.suppressed_groups_count} suppressed)`}
        >
          {d.fairness_lens.groups.length === 0 ? (
            <p className="text-sm text-[var(--ink-2)]">
              All volunteer demographic and device cohorts have fewer than 20 cases and are omitted
              for privacy and statistical stability.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] font-mono uppercase text-[var(--ink-3)]">
                  <th className="py-2">Dimension · Group</th>
                  <th className="py-2">Cases (≥20)</th>
                  <th className="py-2">Doubt Rate</th>
                  <th className="py-2">Dismissed</th>
                </tr>
              </thead>
              <tbody>
                {d.fairness_lens.groups.map((g) => (
                  <tr
                    key={`${g.dimension}-${g.group}`}
                    className="border-b border-[var(--line)] last:border-none"
                  >
                    <td className="py-2">
                      {g.dimension}: <strong>{g.group}</strong>
                    </td>
                    <td className="py-2 font-mono">{g.cases_count}</td>
                    <td className="py-2 font-mono">{Math.round(g.doubt_rate * 100)}%</td>
                    <td className="py-2 font-mono">{Math.round(g.dismissal_rate * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        {/* 4. Candidate Burden */}
        <Panel
          title="Candidate Burden"
          note={`Proof Room drop-off: ${d.burden.proof_room_dropoff_pct}%`}
        >
          <ul className="flex flex-col gap-2.5 text-xs">
            {d.burden.roles.map((r) => (
              <li
                key={r.role_id}
                className="flex items-center justify-between rounded-lg border border-[var(--line)] px-3 py-2 bg-[var(--bg-soft)]"
              >
                <span className="font-medium text-[var(--ink)]">{r.role_title}</span>
                <span className="font-mono text-[var(--ink-2)]">~{r.median_minutes} min</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  )
}
