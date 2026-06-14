import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CheckCircle2, FileText, PauseCircle, Square, X } from 'lucide-react'
import type { TestCase } from '@/mock/data'
import type { CaseLive, RunLive } from '@/hooks/useRunEngine'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { StatusPill } from '@/components/shared/StatusPill'
import { dur, springSoft } from '@/lib/motion'
import { QueueRail } from './live/QueueRail'
import { BrowserFrame } from './live/BrowserFrame'
import { ActionLogRail } from './live/ActionLogRail'
import { HumanInLoopPanel } from './live/HumanInLoopPanel'

// The engine may pause a case to ask the human a question (the in-the-loop beat).
// CaseLive doesn't yet carry this field, so read it tolerantly here without
// touching the (frozen) engine. `question` is the prompt the agent surfaces.
interface AwaitInfo {
  question?: string
  agentName?: string
}
function awaitingOf(live: CaseLive): AwaitInfo | null {
  const a = (live as CaseLive & { awaiting?: AwaitInfo | null }).awaiting
  return a ?? null
}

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
  onRespond,
  onAbort,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  run: RunLive
  cases: TestCase[]
  targetUrl: string
  onOpenRelay: (caseId: string) => void
  onRespond: (caseId: string, decision: 'pass' | 'fail', message: string) => void
  /**
   * Aborts the run: stops the engine + cancels its timers (Board wires this to
   * `reset`). Optional — when omitted the Abort button simply closes the theater.
   */
  onAbort?: () => void
}): React.JSX.Element {
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const { id: projectId } = useParams()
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

  // When the focused case is paused asking the human, the in-the-loop panel takes
  // over the right rail and the center frame dims behind a "paused" overlay.
  const awaiting = awaitingOf(live)
  const agentName = awaiting?.agentName ?? focusCase?.assignee.name ?? 'The agent'
  const question = awaiting?.question?.trim() || live.narration

  // The run reached its end (every case resolved). Drives the completion CTA and
  // suppresses the live "paused" pulse.
  const finished = run.finished

  // Focus the human-in-the-loop panel the moment the run pauses for input, so a
  // screen-reader user is taken straight to the question instead of being left in
  // the dimmed browser frame. Keyed on the focused case so re-pauses re-announce.
  const hilRef = useRef<HTMLElement | null>(null)
  // Initial dialog focus lands on the heading so the accessible name is read out.
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const awaitKey = awaiting ? focusId ?? 'awaiting' : null
  useEffect(() => {
    if (!awaitKey) return
    // Defer past Radix's own open-focus so we don't fight the dialog's autofocus.
    const t = window.setTimeout(() => hilRef.current?.focus(), 0)
    return () => window.clearTimeout(t)
  }, [awaitKey])

  function abort() {
    onAbort?.()
    onOpenChange(false)
  }

  function viewReport() {
    onOpenChange(false)
    if (projectId) navigate(`/p/${projectId}/report`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="bg-background/80 backdrop-blur-xl" />
        {/* Radix Content traps focus, moves it in on open, restores it to the
            trigger on close, marks background siblings inert, and handles Esc —
            so the live layout just lives inside it (no hand-rolled aria-modal). */}
        <DialogPrimitive.Content
          // Move initial focus to the heading rather than the first control, so the
          // accessible name is announced and tabbing starts from the top.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            headingRef.current?.focus()
          }}
          className="fixed left-1/2 top-1/2 z-50 flex h-[80vh] w-full max-w-6xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-lg data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
        <DialogTitle
          ref={headingRef}
          tabIndex={-1}
          className="sr-only outline-none"
        >
          Live agent run{focusCase ? ` — ${focusCase.title}` : ''}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Watch AI agents execute test cases in a real browser. The run pauses and asks for your
          decision when a case needs human judgment.
        </DialogDescription>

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

          {/* Abort cancels the run + timers; only meaningful while it's live. */}
          {run.active && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={abort}
              className="shrink-0"
            >
              <Square className="h-3.5 w-3.5" />
              Abort
            </Button>
          )}

          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close live run"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </DialogClose>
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

          <div className="relative flex min-h-0 flex-col p-4">
            <div
              className={
                awaiting
                  ? 'flex min-h-0 flex-1 flex-col opacity-50 transition-opacity duration-300'
                  : 'flex min-h-0 flex-1 flex-col transition-opacity duration-300'
              }
              aria-hidden={awaiting ? true : undefined}
            >
              <BrowserFrame
                key={focusId ?? 'none'}
                live={live}
                host={host}
                onOpenRelay={onOpenRelay}
              />
            </div>

            {/* Paused overlay — the run halts here until the human responds. The
                role="alert" makes a screen reader announce the pause immediately. */}
            <AnimatePresence>
              {awaiting && (
                <motion.div
                  className="pointer-events-none absolute inset-4 z-20 flex items-center justify-center"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                  transition={reduce ? { duration: dur.base } : springSoft}
                >
                  <div
                    role="alert"
                    className="flex items-center gap-2.5 rounded-full border border-agent/40 bg-card/90 px-4 py-2 shadow-lg backdrop-blur"
                  >
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      {!reduce && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-agent opacity-70" />
                      )}
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-agent" />
                    </span>
                    <PauseCircle className="h-4 w-4 text-agent" />
                    <span className="text-sm font-semibold text-foreground">
                      Paused — needs your input
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Completion banner — once the run finishes, offer the report instead
                of leaving the modal open forever with nothing happening. */}
            <AnimatePresence>
              {finished && !awaiting && (
                <motion.div
                  className="absolute inset-x-4 bottom-4 z-20 flex items-center justify-center"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  transition={reduce ? { duration: dur.base } : springSoft}
                >
                  <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      Run complete
                    </span>
                    <div className="flex items-center gap-2">
                      <DialogClose asChild>
                        <Button type="button" variant="outline" size="sm">
                          Close
                        </Button>
                      </DialogClose>
                      <Button type="button" size="sm" onClick={viewReport}>
                        <FileText className="h-3.5 w-3.5" />
                        View report
                      </Button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="min-h-0 border-l border-border p-4">
            {awaiting ? (
              <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
                <HumanInLoopPanel
                  key={focusId ?? 'awaiting'}
                  ref={hilRef}
                  question={question}
                  agentName={agentName}
                  onRespond={(decision, message) =>
                    focusId && onRespond(focusId, decision, message)
                  }
                />
                <ActionLogRail
                  narration={live.narration}
                  confidence={live.confidence}
                  actions={live.actions}
                />
              </div>
            ) : (
              <ActionLogRail
                narration={live.narration}
                confidence={live.confidence}
                actions={live.actions}
                className="h-full"
              />
            )}
          </div>
        </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
