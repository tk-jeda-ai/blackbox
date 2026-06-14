import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { CaseStatus, TestCase } from '@/mock/data'
import { statusMeta, counterOrder, countCases } from '@/lib/status'
import { dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'

export function StatusCounters({
  cases,
  awaitingIds,
  selected,
  onToggle,
  className,
}: {
  cases: TestCase[]
  /**
   * Case ids the run engine has paused on (running + awaiting a human). These
   * fold into the "Needs human" bucket so the counter agrees with the per-row
   * "Needs you" badge during a pause (P2-12).
   */
  awaitingIds?: ReadonlySet<string>
  /** Active filter status, lifted by the board. When set, that chip reads pressed. */
  selected?: CaseStatus | null
  /** Toggle handler. When provided, the counters become operable filter chips. */
  onToggle?: (status: CaseStatus) => void
  className?: string
}) {
  const counts = countCases(cases, awaitingIds)
  const interactive = typeof onToggle === 'function'

  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      role={interactive ? 'group' : undefined}
      aria-label={interactive ? 'Filter cases by status' : undefined}
    >
      {counterOrder.map((status) => {
        const meta = statusMeta[status]
        const count = counts[status]
        const isSelected = selected === status
        const dimmed = selected != null && !isSelected

        // The dot + always-present text label keep status legible without relying
        // on colour alone (P2-6); the dot is never the sole signal.
        const inner = (
          <>
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden />
            <AnimatedNumber value={count} />
            <span className={cn(interactive && isSelected ? 'text-foreground' : 'text-muted-foreground')}>
              {meta.label}
            </span>
          </>
        )

        const base =
          'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors'

        if (!interactive) {
          return (
            <div key={status} className={cn(base, 'border-border bg-card')}>
              {inner}
            </div>
          )
        }

        return (
          <button
            key={status}
            type="button"
            aria-pressed={isSelected}
            aria-label={`${isSelected ? 'Remove filter' : 'Filter by'} ${meta.label} — ${count}`}
            onClick={() => onToggle?.(status)}
            className={cn(
              base,
              'cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
              isSelected
                ? 'border-ring bg-accent text-foreground shadow-sm'
                : 'border-border bg-card hover:border-ring/50 hover:bg-accent/50',
              dimmed && 'opacity-60 hover:opacity-100',
            )}
          >
            {inner}
          </button>
        )
      })}
    </div>
  )
}

/** Eases to the target integer and pops on every change — the board "tallying up". */
function AnimatedNumber({ value }: { value: number }) {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(value)
  // Tracks the last committed display so the next animation knows where to start
  // from. Written only inside effects (never during render).
  const displayRef = useRef(value)
  useEffect(() => {
    displayRef.current = display
  }, [display])

  useEffect(() => {
    const from = displayRef.current
    if (reduce || from === value) {
      setDisplay(value)
      return
    }
    const delta = value - from
    const steps = Math.min(Math.abs(delta), 12)
    if (steps <= 1) {
      setDisplay(value)
      return
    }
    let i = 0
    const id = window.setInterval(() => {
      i += 1
      setDisplay(Math.round(from + (delta * i) / steps))
      if (i >= steps) window.clearInterval(id)
    }, 30)
    return () => window.clearInterval(id)
  }, [value, reduce])

  return (
    <motion.span
      key={reduce ? undefined : value}
      className="tabular-nums font-semibold"
      initial={reduce ? false : { scale: 0.72, opacity: 0.6 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: dur.fast, ease: ease.out }}
    >
      {display}
    </motion.span>
  )
}
