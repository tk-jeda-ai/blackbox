import { useEffect, useRef } from 'react'
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from 'motion/react'
import {
  Camera,
  CircleCheck,
  Keyboard,
  MousePointerClick,
  Navigation,
  Siren,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { AgentAction, AgentActionKind } from '@/mock/data'
import { dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { ConfidenceMeter } from './ConfidenceMeter'

const ICON: Record<AgentActionKind, LucideIcon> = {
  navigate: Navigation,
  click: MousePointerClick,
  type: Keyboard,
  assert: CircleCheck,
  screenshot: Camera,
  escalate: Siren,
}

const VERB: Record<AgentActionKind, string> = {
  navigate: 'Navigate',
  click: 'Click',
  type: 'Type',
  assert: 'Assert',
  screenshot: 'Capture',
  escalate: 'Escalate',
}

function ActionRow({ action, latest, reduce }: { action: AgentAction; latest: boolean; reduce: boolean | null }) {
  const Icon = ICON[action.kind]
  const escalate = action.kind === 'escalate'

  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: dur.base, ease: ease.out }}
      className={cn(
        'flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-sm',
        escalate
          ? 'border border-warning/40 bg-warning/10'
          : latest
            ? 'bg-accent/60'
            : 'bg-transparent',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
          escalate ? 'bg-warning/20 text-warning' : 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('leading-snug', escalate && 'font-medium text-warning')}>
          <span className={cn('font-medium', !escalate && 'text-foreground')}>
            {VERB[action.kind]}
          </span>{' '}
          <span className={cn(!escalate && 'text-muted-foreground')}>{action.detail}</span>
        </p>
      </div>
      <span className="tabular mt-0.5 shrink-0 text-[11px] tabular-nums text-muted-foreground/70">
        @{action.at}s
      </span>
    </motion.li>
  )
}

export function ActionLogRail({
  narration,
  confidence,
  actions,
  className,
}: {
  narration: string
  confidence: number
  actions: AgentAction[]
  className?: string
}) {
  const reduce = useReducedMotion()
  const scroller = useRef<HTMLOListElement>(null)

  // Auto-scroll to newest as actions stream in.
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? 'auto' : 'smooth' })
  }, [actions.length, narration, reduce])

  return (
    <div className={cn('flex min-h-0 flex-col gap-4', className)}>
      {/* Narration — the agent's current thought */}
      <div className="min-h-[3.5rem]">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
          Agent
        </p>
        <div className="relative mt-1 min-h-[2.5rem]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={narration}
              initial={reduce ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 1 } : { opacity: 0, y: -4 }}
              transition={reduce ? { duration: 0 } : { duration: dur.fast, ease: ease.out }}
              className="text-[15px] font-medium leading-snug text-foreground"
            >
              {narration}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>

      <ConfidenceMeter value={confidence} />

      <div className="min-h-0 flex-1">
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/70">
          Action log
        </p>
        <ol
          ref={scroller}
          className="h-full space-y-1 overflow-y-auto pr-1"
          aria-live="polite"
        >
          {actions.length === 0 ? (
            <li className="px-2.5 py-2 text-sm text-muted-foreground">Waiting for the agent…</li>
          ) : (
            actions.map((a, i) => (
              <ActionRow
                key={`${a.kind}-${a.at}-${i}`}
                action={a}
                latest={i === actions.length - 1}
                reduce={reduce}
              />
            ))
          )}
        </ol>
      </div>
    </div>
  )
}
