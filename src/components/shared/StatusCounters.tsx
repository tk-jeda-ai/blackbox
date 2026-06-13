import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { TestCase } from '@/mock/data'
import { statusMeta, counterOrder, countByStatus } from '@/lib/status'
import { dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'

export function StatusCounters({ cases, className }: { cases: TestCase[]; className?: string }) {
  const counts = countByStatus(cases.map((c) => c.status))
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {counterOrder.map((status) => {
        const meta = statusMeta[status]
        return (
          <div
            key={status}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs"
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
            <AnimatedNumber value={counts[status]} />
            <span className="text-muted-foreground">{meta.label}</span>
          </div>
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
