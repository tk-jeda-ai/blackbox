import { motion, useReducedMotion } from 'motion/react'
import { dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'

// Horizontal confidence bar that visibly drops + turns amber/red as the agent
// loses certainty — the visual cue that precedes an escalation.
function tone(value: number): { bar: string; text: string } {
  if (value >= 0.8) return { bar: 'bg-success', text: 'text-success' }
  if (value >= 0.6) return { bar: 'bg-warning', text: 'text-warning' }
  return { bar: 'bg-destructive', text: 'text-destructive' }
}

export function ConfidenceMeter({ value, className }: { value: number; className?: string }) {
  const reduce = useReducedMotion()
  const pct = Math.round(value * 100)
  const t = tone(value)

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Confidence
        </span>
        <span className={cn('tabular text-sm font-semibold tabular-nums transition-colors', t.text)}>
          {pct}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <motion.div
          className={cn('h-full rounded-full transition-colors', t.bar)}
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={reduce ? { duration: 0 } : { duration: dur.slow, ease: ease.inOut }}
        />
      </div>
      {/* Threshold marker — escalation fires below 0.8 */}
      <div className="relative h-0">
        <div
          className="absolute -top-[14px] h-3.5 w-px bg-foreground/25"
          style={{ left: '80%' }}
          aria-hidden
        />
      </div>
    </div>
  )
}
