import type { HiringStageRecord, StageLinkComparison } from '@/lib/hiring-types'
import { PearlBead } from './PearlBead'
import { ThreadSegment } from './ThreadSegment'

export function IdentityThread({
  candidateId,
  stages,
  links,
  selectedStageId,
  onSelectStage,
}: {
  candidateId: string
  stages: HiringStageRecord[]
  links: StageLinkComparison[]
  selectedStageId: string | null
  onSelectStage: (stageId: string) => void
}) {
  if (!stages.length) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--line-2)] p-6 text-center text-sm text-[var(--ink-3)]">
        No hiring stages recorded yet. Upload an Application Photo or Interview recording to start
        the Golden Thread.
      </div>
    )
  }

  const linkMap = new Map<string, StageLinkComparison>()
  for (const lnk of links) {
    linkMap.set(`${lnk.a}__${lnk.b}`, lnk)
  }

  return (
    <div className="overflow-x-auto pb-2">
      <div className="inline-flex items-center gap-1 min-w-full py-2">
        {stages.map((stage, idx) => {
          const next = stages[idx + 1]
          const link = next
            ? linkMap.get(`${stage.id}__${next.id}`) ?? {
                a: stage.id,
                b: next.id,
              }
            : null
          return (
            <div key={stage.id} className="inline-flex items-center gap-1 shrink-0">
              <PearlBead
                stage={stage}
                selected={selectedStageId === stage.id}
                onClick={() => onSelectStage(stage.id)}
              />
              {link && <ThreadSegment candidateId={candidateId} link={link} />}
            </div>
          )
        })}
      </div>
    </div>
  )
}
