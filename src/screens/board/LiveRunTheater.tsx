import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import type { TestCase } from '@/mock/data'
import type { CaseLive, RunLive } from '@/hooks/useRunEngine'
import { StatusPill } from '@/components/shared/StatusPill'
import { dur, ease, springSoft } from '@/lib/motion'
import { QueueRail } from './live/QueueRail'
import { BrowserFrame } from './live/BrowserFrame'
import { ActionLogRail } from './live/ActionLogRail'

const PLACEHOLDER: CaseLive = {
  caseId: '—',
  status: 'queued',
  actions: [],
  confidence: 0.9,
  narration: 'Preparing the run…',
  url: '',
  frameKey: 0,
  held: false,
}

function fmt(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

// Counts up while the run is active; freezes on finish; resets when reopened.
function useElapsed(active: boolean, open: boolean) {
  const [elapsed, setElapsed] = useState(0)
  const start = useRef<number | null>(null)

  // Reset the timer to zero the moment the theater closes (adjust-during-render
  // pattern; ref re-anchoring happens inside the effect, never during render).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (!open) setElapsed(0)
  }

  useEffect(() => {
    if (!open) {
      start.current = null
      return
    }
    if (!active) return
    if (start.current === null) start.current = Date.now() - elapsed * 1000
    const id = window.setInterval(() => {
      if (start.current !== null) setElapsed(Math.floor((Date.now() - start.current) / 1000))
    }, 1000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open])

  return elapsed
}

export function LiveRunTheater({
  open,
  onOpenChange,
  run,
  cases,
  targetUrl,
  onOpenRelay,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  run: RunLive
  cases: TestCase[]
  targetUrl: string
  onOpenRelay: (caseId: string) => void
}): React.JSX.Element {
  const reduce = useReducedMotion()
  const host = targetUrl.replace(/^https?:\/\//, '')
  const elapsed = useElapsed(run.active, open)

  // Local focus. While the run is active and the user hasn't pinned a card, the
  // view follows the active case; clicking a queue card pins focus to it.
  const [pinnedId, setPinnedId] = useState<string | null>(null)

  // Clear the pin between opens so a fresh run follows the agent again
  // (adjust-during-render pattern; runs before paint, no extra commit).
  const [pinWasOpen, setPinWasOpen] = useState(open)
  if (open !== pinWasOpen) {
    setPinWasOpen(open)
    if (!open) setPinnedId(null)
  }

  const focusId = pinnedId ?? run.activeCaseId ?? run.order[0] ?? null
  const live = (focusId && run.cases[focusId]) || PLACEHOLDER
  const focusCase = cases.find((c) => c.id === focusId)

  // Esc closes.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Live agent run"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: dur.base, ease: ease.out }}
        >
          {/* backdrop */}
          <button
            type="button"
            aria-label="Close live run"
            onClick={() => onOpenChange(false)}
            className="absolute inset-0 cursor-default bg-background/80 backdrop-blur-xl"
          />

          {/* panel */}
          <motion.div
            className="relative flex h-[80vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-lg"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 12 }}
            transition={reduce ? { duration: dur.base } : springSoft}
          >
            {/* ── TOP BAR ── */}
            <header className="flex items-center gap-3 border-b border-border px-5 py-3">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                {run.active && !reduce && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-grad-agent opacity-70" />
                )}
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-grad-agent" />
              </span>
              <span className="shrink-0 text-sm font-semibold">Live run</span>

              <div className="mx-1 hidden h-4 w-px bg-border sm:block" />

              <div className="flex min-w-0 flex-1 items-center gap-2">
                <p className="truncate text-sm text-muted-foreground">
                  {focusCase?.title ?? 'Dispatching cases…'}
                </p>
                {focusId && run.cases[focusId] && <StatusPill status={live.status} />}
              </div>

              <span
                className="tabular shrink-0 rounded-md bg-muted px-2 py-1 text-sm font-medium tabular-nums text-muted-foreground"
                aria-label="Elapsed time"
              >
                {fmt(elapsed)}
              </span>

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            {/* ── BODY: 3 zones ── */}
            <div className="grid min-h-0 flex-1 grid-cols-[16rem_1fr_20rem]">
              <div className="min-h-0 border-r border-border p-3">
                <QueueRail
                  run={run}
                  cases={cases}
                  selectedId={pinnedId}
                  onSelect={(id) => setPinnedId((cur) => (cur === id ? null : id))}
                  className="h-full"
                />
              </div>

              <div className="flex min-h-0 flex-col p-4">
                <BrowserFrame
                  key={focusId ?? 'none'}
                  live={live}
                  host={host}
                  onOpenRelay={onOpenRelay}
                />
              </div>

              <div className="min-h-0 border-l border-border p-4">
                <ActionLogRail
                  narration={live.narration}
                  confidence={live.confidence}
                  actions={live.actions}
                  className="h-full"
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
