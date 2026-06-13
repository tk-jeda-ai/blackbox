import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Bot, CircleCheck, Lock, Radio, User } from 'lucide-react'
import type { CaseStatus } from '@/mock/data'
import type { CaseLive } from '@/hooks/useRunEngine'
import { ease, dur, springSoft } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { CursorLayer } from './CursorLayer'
import { cursorTarget } from './cursorTarget'

const TERMINAL: CaseStatus[] = ['pass', 'fail', 'needs_human']

const VERDICT_TINT: Partial<Record<CaseStatus, string>> = {
  pass: 'bg-success',
  fail: 'bg-destructive',
  needs_human: 'bg-warning',
}

// Derive the last action's kind from a live case to drive the page reaction.
function lastKind(live: CaseLive) {
  return live.actions.length ? live.actions[live.actions.length - 1].kind : undefined
}

// Pull the "typed" text out of a type action's detail (e.g. `email = qa@demo.test`).
function typedValue(detail: string) {
  const eq = detail.indexOf('=')
  return eq >= 0 ? detail.slice(eq + 1).trim() : detail
}

function StoreName({ host }: { host: string }) {
  // Derive a friendly site name from the host (e.g. app.demo.store → "Demo").
  const parts = host.split('.').filter((p) => p && p !== 'www' && p !== 'app')
  const name = parts[0] ?? host
  return <span className="capitalize">{name}</span>
}

// ── The simulated page that reacts to the agent's latest action ────────────────

function SimulatedPage({ live, host, reduce }: { live: CaseLive; host: string; reduce: boolean | null }) {
  const kind = lastKind(live)
  const typeAction = kind === 'type' ? live.actions[live.actions.length - 1] : undefined
  const value = typeAction ? typedValue(typeAction.detail) : ''

  return (
    <div className="flex h-full flex-col">
      {/* faux site nav */}
      <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="h-5 w-5 rounded-md bg-grad-agent" />
          <span className="text-sm font-semibold">
            <StoreName host={host} />
          </span>
        </div>
        <nav className="hidden items-center gap-4 text-xs text-muted-foreground sm:flex">
          <span>Shop</span>
          <span>Cart</span>
          <span>Account</span>
        </nav>
      </div>

      {/* content */}
      <div className="flex-1 space-y-4 px-6 py-6">
        <div className="h-6 w-2/5 rounded-md bg-foreground/10" />
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2 rounded-lg border border-border/70 bg-muted/40 p-3">
            <div className="h-20 rounded-md bg-foreground/[0.06]" />
            <div className="h-3 w-3/4 rounded bg-foreground/10" />
            <div className="h-3 w-1/3 rounded bg-foreground/10" />
          </div>
          <div className="space-y-3 rounded-lg border border-border/70 p-3">
            {/* a form field — shows typed text + caret on a type action */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-16 rounded bg-foreground/10" />
              <div
                className={cn(
                  'flex h-8 items-center rounded-md border bg-background px-2 text-xs',
                  kind === 'type' ? 'border-agent ring-1 ring-agent/40' : 'border-border',
                )}
              >
                <span className="truncate text-foreground">{kind === 'type' ? value : ''}</span>
                {kind === 'type' && !reduce && (
                  <motion.span
                    className="ml-px inline-block h-3.5 w-px bg-agent"
                    animate={{ opacity: [1, 1, 0, 0] }}
                    transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
                  />
                )}
              </div>
            </div>
            {/* a primary button — pulses subtly on a click action */}
            <div
              className={cn(
                'flex h-8 items-center justify-center rounded-md text-xs font-medium text-primary-foreground',
                kind === 'click' ? 'bg-primary' : 'bg-primary/85',
              )}
            >
              Continue
            </div>
            <div className="h-3 w-1/2 rounded bg-foreground/10" />
          </div>
        </div>
        <div className="h-3 w-full rounded bg-foreground/[0.07]" />
        <div className="h-3 w-4/5 rounded bg-foreground/[0.07]" />
      </div>

      {/* assert check overlay */}
      <AnimatePresence>
        {kind === 'assert' && (
          <motion.div
            key={live.frameKey}
            className="pointer-events-none absolute right-5 top-16 flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 text-xs font-medium text-success"
            initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 1 } : { opacity: 0 }}
            transition={{ duration: dur.fast, ease: ease.out }}
          >
            <CircleCheck className="h-3.5 w-3.5" />
            Assertion held
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── The browser frame ──────────────────────────────────────────────────────────

export function BrowserFrame({
  live,
  host,
  onOpenRelay,
}: {
  live: CaseLive
  host: string
  onOpenRelay: (caseId: string) => void
}) {
  const reduce = useReducedMotion()
  const kind = lastKind(live)
  const target = cursorTarget(live.frameKey)
  const terminal = TERMINAL.includes(live.status)
  const isHandoff = live.status === 'needs_human'

  // Ripple fires on click/type frames (when the cursor "acts").
  const showRipple = (kind === 'click' || kind === 'type') && !reduce
  const ripple = showRipple ? live.frameKey : null

  // A navigate action cross-fades the whole page. Key the page wrapper by url so
  // AnimatePresence swaps it; non-navigate frames keep the same key (no flash).
  const navKey = live.url

  // Verdict tint flash — fires once when a terminal status lands.
  const [tintKey, setTintKey] = useState(0)
  const prevStatus = useRef(live.status)
  useEffect(() => {
    if (live.status !== prevStatus.current && TERMINAL.includes(live.status)) {
      setTintKey((k) => k + 1)
    }
    prevStatus.current = live.status
  }, [live.status])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-md">
      {/* chrome bar */}
      <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-3 py-2.5">
        <div className="flex gap-1.5">
          <span className="h-3 w-3 rounded-full bg-destructive/70" />
          <span className="h-3 w-3 rounded-full bg-warning/70" />
          <span className="h-3 w-3 rounded-full bg-success/70" />
        </div>
        <div className="flex h-7 flex-1 items-center gap-2 overflow-hidden rounded-md border border-border bg-background px-2.5">
          <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
          <div className="relative flex-1 overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={live.url}
                initial={reduce ? false : { opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? { opacity: 1 } : { opacity: 0, x: 4 }}
                transition={{ duration: dur.fast, ease: ease.out }}
                className="tabular block truncate text-xs text-muted-foreground"
              >
                https://{live.url}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
        {/* LIVE badge */}
        <div className="absolute left-3 top-3 z-30 flex items-center gap-1.5 rounded-full border border-border/60 bg-card/80 px-2.5 py-1 text-[11px] font-medium shadow-sm backdrop-blur">
          <span className="relative flex h-2 w-2">
            {!reduce && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-agent opacity-75" />
            )}
            <span className="relative inline-flex h-2 w-2 rounded-full bg-agent" />
          </span>
          <Radio className="h-3 w-3 text-agent" />
          <span className="tabular tabular-nums">LIVE · {live.caseId}</span>
        </div>

        {/* the page — cross-fades on navigate */}
        <div className={cn('relative h-full', live.held && 'opacity-60 transition-opacity duration-300')}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={navKey}
              className="absolute inset-0"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? { opacity: 1 } : { opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.18, ease: ease.out }}
            >
              <SimulatedPage live={live} host={host} reduce={reduce} />
            </motion.div>
          </AnimatePresence>

          {/* navigate loading shimmer */}
          <AnimatePresence>
            {kind === 'navigate' && !reduce && (
              <motion.div
                key={`shimmer-${live.frameKey}`}
                className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-grad-agent"
                initial={{ scaleX: 0, transformOrigin: 'left' }}
                animate={{ scaleX: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5, ease: ease.out }}
              />
            )}
          </AnimatePresence>
        </div>

        {/* cursor + click ripple */}
        {!reduce && <CursorLayer target={target} ripple={ripple} held={live.held} />}

        {/* verdict tint flash */}
        <AnimatePresence>
          {terminal && (
            <motion.div
              key={`tint-${tintKey}`}
              className={cn('pointer-events-none absolute inset-0 z-10', VERDICT_TINT[live.status])}
              initial={{ opacity: 0.08 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: ease.out }}
            />
          )}
        </AnimatePresence>

        {/* handoff card — rises from the bottom on escalation */}
        <AnimatePresence>
          {isHandoff && (
            <motion.div
              className="absolute inset-x-3 bottom-3 z-30"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 40 }}
              transition={reduce ? { duration: dur.base } : springSoft}
            >
              <div className="rounded-xl border border-warning/40 bg-card/95 p-4 shadow-lg backdrop-blur">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-agent/15 text-agent">
                      <Bot className="h-4 w-4" />
                    </span>
                    <ArrowRight className="h-4 w-4 text-warning" />
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
                      <User className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-warning">Relaying to a human.</p>
                    <p className="truncate text-xs text-muted-foreground">
                      Low confidence — a person needs to make this call.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRelay(live.caseId)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-warning/50 bg-warning/15 px-3 py-2 text-sm font-semibold text-warning shadow-sm transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                  >
                    Open the relay
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
