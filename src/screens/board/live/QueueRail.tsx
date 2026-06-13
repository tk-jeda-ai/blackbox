import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'motion/react'
import type { TestCase } from '@/mock/data'
import type { RunLive } from '@/hooks/useRunEngine'
import { StatusPill } from '@/components/shared/StatusPill'
import { cn } from '@/lib/utils'

export function QueueRail({
  run,
  cases,
  selectedId,
  onSelect,
  className,
}: {
  run: RunLive
  cases: TestCase[]
  selectedId: string | null
  onSelect: (caseId: string) => void
  className?: string
}) {
  const reduce = useReducedMotion()
  const titleById = new Map(cases.map((c) => [c.id, c.title]))
  const activeRef = useRef<HTMLButtonElement>(null)

  // Keep the active case visible as the run advances.
  useEffect(() => {
    activeRef.current?.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'nearest',
    })
  }, [run.activeCaseId, reduce])

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <p className="mb-2 px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
        Queue · {run.order.length}
      </p>
      <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {run.order.map((id) => {
          const live = run.cases[id]
          if (!live) return null
          const isActive = run.activeCaseId === id
          const isSelected = selectedId === id
          return (
            <li key={id}>
              <button
                ref={isActive ? activeRef : undefined}
                type="button"
                onClick={() => onSelect(id)}
                aria-current={isSelected ? 'true' : undefined}
                className={cn(
                  'w-full rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive
                    ? 'border-agent bg-agent/10 shadow-[0_0_0_1px_var(--agent),0_0_18px_-6px_var(--agent)]'
                    : isSelected
                      ? 'border-border bg-accent/60'
                      : 'border-border bg-card hover:bg-accent/40',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular text-[11px] font-semibold tabular-nums text-muted-foreground">
                    {id}
                  </span>
                  <StatusPill status={live.status} />
                </div>
                <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-foreground">
                  {titleById.get(id) ?? id}
                </p>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
