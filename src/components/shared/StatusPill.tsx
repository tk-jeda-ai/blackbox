import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { CaseStatus } from '@/mock/data'
import { statusMeta } from '@/lib/status'
import { dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'

const TERMINAL: CaseStatus[] = ['pass', 'fail', 'needs_human']

export function StatusPill({ status, className }: { status: CaseStatus; className?: string }) {
  const meta = statusMeta[status]
  const reduce = useReducedMotion()
  const prev = useRef<CaseStatus>(status)
  const [ping, setPing] = useState(false)

  // Fire a single ring-ping the moment a case lands on a terminal verdict.
  useEffect(() => {
    const becameTerminal =
      prev.current !== status && TERMINAL.includes(status) && !TERMINAL.includes(prev.current)
    prev.current = status
    if (becameTerminal && !reduce) {
      setPing(true)
      const t = window.setTimeout(() => setPing(false), 700)
      return () => window.clearTimeout(t)
    }
  }, [status, reduce])

  const pingTone =
    status === 'pass' ? 'bg-success/30' : status === 'fail' ? 'bg-destructive/30' : 'bg-warning/30'

  return (
    <span
      className={cn(
        'relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium',
        meta.className,
        className,
      )}
    >
      {/* one-shot celebratory ring on the verdict landing */}
      <AnimatePresence>
        {ping && (
          <motion.span
            aria-hidden
            className={cn('absolute inset-0 rounded-full', pingTone)}
            initial={{ opacity: 0.7, scale: 1 }}
            animate={{ opacity: 0, scale: 1.5 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: ease.out }}
          />
        )}
      </AnimatePresence>

      <span className="relative inline-flex h-1.5 w-1.5">
        {status === 'running' && !reduce && (
          <motion.span
            aria-hidden
            className={cn('absolute inset-0 rounded-full', meta.dot)}
            initial={{ opacity: 0.6, scale: 1 }}
            animate={{ opacity: 0, scale: 2.4 }}
            transition={{ duration: 1.1, ease: ease.out, repeat: Infinity }}
          />
        )}
        <span className={cn('relative h-1.5 w-1.5 rounded-full', meta.dot)} />
      </span>

      <motion.span
        key={status}
        initial={reduce ? false : { opacity: 0, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: dur.fast, ease: ease.out }}
        className="relative"
      >
        {meta.label}
      </motion.span>
    </span>
  )
}
