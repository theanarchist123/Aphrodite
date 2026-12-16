import { useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Panel } from '@/components/ui/Panel'
import { createRole, fetchRecipeTemplates, getRole, updateRole } from '@/lib/studio-api'
import { SAMPLE_ROLES } from '@/mocks/master-fixtures'
import type { HiringRole, RecipeBlock, RecipeStep } from '@/lib/studio-types'

const BLOCK_PALETTE: Array<Omit<RecipeBlock, 'id'>> = [
  {
    type: 'identity_anchor',
    label: 'Identity Anchor (Masked Aadhaar / PAN + Selfie)',
    proof: 'identity',
    minutes: 4,
    strength: 'strict',
  },
  {
    type: 'presence_phrase',
    label: 'Random Spoken Phrase',
    proof: 'presence',
    minutes: 2,
    strength: 'standard',
  },
  {
    type: 'presence_headturn',
    label: 'Live Head-Turn Check',
    proof: 'presence',
    minutes: 1,
    strength: 'standard',
  },
  {
    type: 'screening_question',
    label: 'Recorded Screening Question',
    proof: 'ability',
    minutes: 6,
    strength: 'standard',
  },
  {
    type: 'work_sample',
    label: 'Work Sample Walkthrough',
    proof: 'ability',
    minutes: 10,
    strength: 'strict',
  },
  {
    type: 'live_interview',
    label: 'Live Interview + Depth Ladder',
    proof: 'ability',
    minutes: 45,
    strength: 'strict',
  },
  {
    type: 'reference',
    label: 'Reference Call',
    proof: 'identity',
    minutes: 5,
    strength: 'light',
  },
  {
    type: 'day_one_check',
    label: 'Day One Handover Gate',
    proof: 'handover',
    minutes: 2,
    strength: 'strict',
  },
]

export function RecipeComposerPage() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)
  const navigate = useNavigate()

  const templatesQ = useQuery({
    queryKey: ['recipe-templates'],
    queryFn: fetchRecipeTemplates,
  })
  const existingQ = useQuery({
    queryKey: ['role-detail', id],
    queryFn: () => getRole(id!),
    enabled: isEdit,
  })

  const [title, setTitle] = useState('Backend Engineer')
  const [team, setTeam] = useState('Core Engineering')
  const [locationPolicy, setLocationPolicy] = useState('Remote')
  const [requirements, setRequirements] = useState<Array<{ id: string; text: string }>>([
    { id: 'req_1', text: 'Designing resilient APIs & databases' },
    { id: 'req_2', text: 'Clear debugging & testing discipline' },
  ])
  const [steps, setSteps] = useState<RecipeStep[]>(SAMPLE_ROLES[0]!.recipe.steps)
  const [selectedStepIdx, setSelectedStepIdx] = useState(0)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const r = existingQ.data
    if (r) {
      setTitle(r.title)
      setTeam(r.team)
      setLocationPolicy(r.location_policy)
      if (r.requirements.length) setRequirements(r.requirements)
      if (r.recipe.steps?.length) setSteps(r.recipe.steps)
    }
  }, [existingQ.data])

  function applyTemplate(tpl: HiringRole) {
    setTitle(tpl.title)
    setTeam(tpl.team)
    setLocationPolicy(tpl.location_policy)
    setRequirements(tpl.requirements)
    setSteps(tpl.recipe.steps)
    setSelectedStepIdx(0)
  }

  function addBlockToSelectedStep(proto: Omit<RecipeBlock, 'id'>) {
    setSteps((prev) =>
      prev.map((st, idx) =>
        idx === selectedStepIdx
          ? {
              ...st,
              blocks: [
                ...st.blocks,
                { ...proto, id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
              ],
            }
          : st,
      ),
    )
  }

  function removeBlock(stepIdx: number, blkId: string) {
    setSteps((prev) =>
      prev.map((st, idx) =>
        idx === stepIdx ? { ...st, blocks: st.blocks.filter((b) => b.id !== blkId) } : st,
      ),
    )
  }

  const burdenMinutes = steps.reduce(
    (sum, st) =>
      sum +
      st.blocks.reduce((s2, b) => (b.type === 'live_interview' ? s2 : s2 + b.minutes), 0),
    0,
  )
  const highBurden = burdenMinutes > 25

  async function onSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErr(null)
    try {
      if (isEdit && id) {
        await updateRole(id, {
          title,
          team,
          location_policy: locationPolicy,
          requirements,
          recipe: { steps },
        })
      } else {
        await createRole({
          title,
          team,
          location_policy: locationPolicy,
          requirements,
          recipe: { steps },
        })
      }
      navigate('/studio/roles')
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save role recipe.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="wrap py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="eyebrow">Verification setup</div>
          <h1 className="text-3xl font-serif text-[var(--ink)] mt-1">
            {isEdit ? `Edit ${title}` : 'Create a job'}
          </h1>
        </div>
        <Link to="/studio/roles" className="aph-btn">
          ← Jobs
        </Link>
      </div>

      {/* Templates Strip */}
      {templatesQ.data?.items && !isEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
            Templates:
          </span>
          {templatesQ.data.items.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="px-3 py-1.5 rounded-full border border-[var(--line)] bg-[var(--panel)] hover:border-[var(--accent)] text-xs text-[var(--ink-2)]"
            >
              {tpl.title}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={onSave} className="flex flex-col gap-5">
        <Panel>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Role Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Team</span>
              <input
                type="text"
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-3)]">
              <span>Location Policy</span>
              <input
                type="text"
                value={locationPolicy}
                onChange={(e) => setLocationPolicy(e.target.value)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)] font-sans"
              />
            </label>
          </div>
        </Panel>

        <Panel title="Recommended verification" note="Ready to use; customize only if needed">
          <ul className="space-y-2 text-sm">{steps.flatMap(step => step.blocks).map(block => <li key={block.id} className="flex justify-between gap-3"><span>{block.label}</span><span className="text-[var(--ink-2)]">{block.minutes} min</span></li>)}</ul>
        </Panel>
        <details><summary className="aph-btn cursor-pointer self-start mb-4">Customize verification steps</summary>
        {/* Three-Column Composer */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Col 1: Steps rail */}
          <Panel title="Hiring steps" note="Click a step to edit its blocks">
            <div className="flex flex-col gap-2">
              {steps.map((st, idx) => (
                <div
                  key={st.id}
                  onClick={() => setSelectedStepIdx(idx)}
                  className="cursor-pointer rounded-xl border p-3 transition"
                  style={{
                    background: idx === selectedStepIdx ? 'var(--panel-2)' : 'transparent',
                    borderColor: idx === selectedStepIdx ? 'var(--accent)' : 'var(--line)',
                  }}
                >
                  <div className="font-medium text-sm text-[var(--ink)]">{st.name}</div>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {st.blocks.length === 0 ? (
                      <div className="text-[11px] font-mono text-[var(--ink-3)]">
                        Empty — add blocks from palette
                      </div>
                    ) : (
                      st.blocks.map((blk) => (
                        <div
                          key={blk.id}
                          className="rounded-lg bg-black/20 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="truncate">{blk.label}</span>
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation()
                              removeBlock(idx, blk.id)
                            }}
                            className="font-mono text-[10px] text-[var(--ink-3)] hover:text-[var(--crit)]"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {/* Col 2: Proof Blocks Palette */}
          <Panel title="Available checks" note={`Adding to: ${steps[selectedStepIdx]?.name ?? ''}`}>
            <div className="flex flex-col gap-2">
              {BLOCK_PALETTE.map((proto) => (
                <button
                  key={proto.type}
                  type="button"
                  onClick={() => addBlockToSelectedStep(proto)}
                  className="text-left rounded-xl border border-[var(--line)] bg-[var(--panel-2)] hover:border-[var(--accent)] px-3 py-2.5 transition"
                >
                  <div className="text-xs font-medium text-[var(--ink)]">+ {proto.label}</div>
                  <div className="font-mono text-[10px] text-[var(--ink-3)] mt-0.5">
                    proof: {proto.proof} · {proto.minutes}m · {proto.strength}
                  </div>
                </button>
              ))}
            </div>
          </Panel>

          {/* Col 3: Candidate Preview */}
          <Panel title="Candidate preview" note="What applicants see before consenting">
            <div className="rounded-2xl border border-[var(--line-2)] bg-[var(--bg-2)] p-4 flex flex-col gap-3">
              <div className="eyebrow">Signed Invite · {title}</div>
              <div className="text-sm font-medium text-[var(--ink)]">What we'll ask of you</div>
              <ol className="flex flex-col gap-2 text-xs text-[var(--ink-2)] list-decimal pl-4">
                {steps.flatMap((st) => st.blocks).map((b) => (
                  <li key={b.id}>
                    <span className="text-[var(--ink)]">{b.label}</span>{' '}
                    <span className="font-mono text-[10px] text-[var(--ink-3)]">
                      ({b.minutes} min)
                    </span>
                  </li>
                ))}
              </ol>
              <div className="pt-2 border-t border-[var(--line)] font-mono text-[11px] text-[var(--ink-2)]">
                Estimated self-serve proof time: ~{burdenMinutes} minutes
              </div>
            </div>
          </Panel>
        </div>

        </details>
        {/* Role Requirements */}
        <Panel title="Must-Have Requirements" note="Feeds Résumé review & Decision Room">
          <div className="flex flex-col gap-2">
            {requirements.map((req, idx) => (
              <div key={req.id} className="flex gap-2">
                <input
                  type="text"
                  value={req.text}
                  onChange={(e) =>
                    setRequirements((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, text: e.target.value } : r)),
                    )
                  }
                  className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--ink)]"
                />
                <button
                  type="button"
                  onClick={() => setRequirements((prev) => prev.filter((_, i) => i !== idx))}
                  className="aph-btn text-xs"
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setRequirements((prev) => [
                  ...prev,
                  { id: `req_${Date.now()}`, text: '' },
                ])
              }
              className="aph-btn text-xs self-start"
            >
              + Add Requirement
            </button>
          </div>
        </Panel>

        {/* Signature: The Burden Meter */}
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="eyebrow">Estimated candidate time</div>
            <div
              className="font-mono text-xs"
              style={{ color: highBurden ? 'var(--med)' : 'var(--low)' }}
            >
              {burdenMinutes} min self-serve{' '}
              {highBurden ? '— Candidates may drop out. Consider removing a block.' : '(healthy)'}
            </div>
          </div>
          <div className="h-3 rounded-full bg-black/25 border border-[var(--line)] overflow-hidden">
            <div
              className="h-full transition-all"
              style={{
                width: `${Math.min((burdenMinutes / 35) * 100, 100)}%`,
                background: highBurden ? 'var(--med)' : 'var(--low)',
              }}
            />
          </div>
        </Panel>

        {err && <div className="text-xs text-[var(--crit)]">{err}</div>}

        <div className="flex justify-end gap-3">
          <Link to="/studio/roles" className="aph-btn">
            Cancel
          </Link>
          <button type="submit" disabled={saving} className="aph-btn primary">
            {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Create job'}
          </button>
        </div>
      </form>
    </div>
  )
}
