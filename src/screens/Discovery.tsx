import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react'
import {
  Compass,
  Loader2,
  TerminalSquare,
  Sparkles,
  Plus,
  Trash2,
  ArrowRight,
  Check,
  CircleSlash2,
  Wand2,
  LayoutGrid,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/shared/EmptyState'
import { useStore } from '@/lib/store'
import { useTimedReveal } from '@/hooks/useTimedReveal'
import { discoveryLog, type KnowledgeItem } from '@/mock/data'
import { ease, dur, spring, springSoft } from '@/lib/motion'
import { cn } from '@/lib/utils'

export function Discovery() {
  const { id = '' } = useParams()
  const { getProject, discoveryPhase, planPhase } = useStore()
  const project = getProject(id)
  const phase = discoveryPhase(id)

  if (!project) return <div className="px-6 py-10 text-sm text-muted-foreground">Project not found.</div>

  // Discovery hasn't started for this project yet — go set it up.
  if (phase === 'idle') return <Navigate to={`/p/${id}/setup`} replace />

  // A plan already exists — show a READ-ONLY summary, never the editable review
  // (whose "Generate" would rebuild the board and wipe a completed run).
  const planReady = planPhase(id) === 'ready'

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      {phase === 'running' ? (
        <DiscoveryRunning projectId={id} />
      ) : planReady ? (
        <DiscoverySummary projectId={id} />
      ) : (
        <DiscoveryReview projectId={id} />
      )}
    </div>
  )
}

// ── Read-only summary (after a plan has been generated) ──────────────────────

function DiscoverySummary({ projectId }: { projectId: string }) {
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const { getProject, getKnowledge, getCases } = useStore()
  const project = getProject(projectId)!
  const items = getKnowledge(projectId)
  const cases = getCases(projectId)
  const host = project.targetUrl.replace(/^https?:\/\//, '')
  const includedCount = items.filter((i) => i.included).length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Discovered features</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            What BlackBox learned about {host}. The plan is generated — {cases.length} test case
            {cases.length === 1 ? '' : 's'} on the board.
          </p>
        </div>
        <Button onClick={() => navigate(`/p/${projectId}/board`)}>
          <LayoutGrid className="h-4 w-4" />
          View board
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState icon={CircleSlash2} title="No discovered features recorded" />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="divide-y divide-border">
            {items.map((item, i) => (
              <motion.div
                key={item.id}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduce ? { duration: 0 } : { duration: dur.base, ease: ease.out, delay: i * 0.04 }}
                className={cn('flex items-start gap-3 p-3', !item.included && 'opacity-55')}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                    item.included ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {item.included ? <Check className="h-3.5 w-3.5" /> : <CircleSlash2 className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-tight">{item.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>
                </div>
                <Badge variant="outline" className="shrink-0 capitalize">
                  {item.kind}
                </Badge>
              </motion.div>
            ))}
          </div>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        {includedCount} of {items.length} feature{items.length === 1 ? '' : 's'} were included in the plan.
        To explore a different target, create a new project.
      </p>
    </div>
  )
}

// ── In-progress ──────────────────────────────────────────────────────────────

function DiscoveryRunning({ projectId }: { projectId: string }) {
  const reduce = useReducedMotion()
  const { getProject, getKnowledge, setDiscoveryPhase } = useStore()
  const project = getProject(projectId)!
  const features = getKnowledge(projectId)

  // Crawl log streams faster than features so the terminal stays the busy star
  // and features "land" as discrete, satisfying beats beside it.
  const log = useTimedReveal(discoveryLog, { intervalMs: 300 })

  // Hold a visible "complete" beat before advancing to review.
  const [complete, setComplete] = useState(false)
  const feat = useTimedReveal(features, {
    intervalMs: 640,
    onDone: () => {
      setComplete(true)
      window.setTimeout(() => setDiscoveryPhase(projectId, 'review'), reduce ? 500 : 1100)
    },
  })

  const pct = Math.round((log.count / discoveryLog.length) * 100)
  const host = project.targetUrl.replace(/^https?:\/\//, '')
  const found = feat.revealed.length

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="relative flex h-11 w-11 items-center justify-center rounded-xl bg-grad-agent text-white shadow-md">
          <Compass className="h-5 w-5" />
          {!complete && !reduce && (
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-xl ring-2 ring-agent/50"
              animate={{ opacity: [0.5, 0, 0.5], scale: [1, 1.18, 1] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
        </span>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            {complete ? <>Discovery complete</> : <>AI is exploring {host}</>}
            {!complete && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </h1>
          <p className="text-sm text-muted-foreground">
            {complete
              ? `Mapped ${found} testable feature${found === 1 ? '' : 's'} — preparing your review…`
              : 'Opus is crawling the app and identifying testable features.'}
          </p>
        </div>
      </div>

      {/* Progress rail — animated width, no layout thrash. */}
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <motion.div
          className="h-full rounded-full bg-grad-agent"
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={reduce ? { duration: 0 } : { duration: dur.slow, ease: ease.out }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <CrawlTerminal lines={log.revealed} host={host} done={log.done} reduce={!!reduce} />
        <FeatureCrystals items={feat.revealed} count={found} reduce={!!reduce} />
      </div>
    </div>
  )
}

// Terminal-style live crawl log — the visual star. Reads as an inset IDE panel in
// both themes; the newest line carries a typewriter caret.
function CrawlTerminal({ lines, host, done, reduce }: { lines: string[]; host: string; done: boolean; reduce: boolean }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastLine = lines.length - 1

  // Keep the latest line in view as the crawl streams.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines.length])

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-[oklch(0.205_0.018_265)] shadow-md dark:bg-[oklch(0.14_0.015_265)]">
      {/* window chrome */}
      <div className="flex items-center gap-2 border-b border-white/10 px-3.5 py-2.5">
        <span className="flex gap-1.5" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.65_0.18_25)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.78_0.15_85)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[oklch(0.7_0.16_150)]" />
        </span>
        <span className="ml-1 flex items-center gap-1.5 truncate font-mono text-[11px] text-white/55">
          <TerminalSquare className="h-3.5 w-3.5" />
          crawl · {host}
        </span>
        <span className="ml-auto flex items-center gap-1.5 font-mono text-[11px] text-white/45">
          <span className={cn('h-1.5 w-1.5 rounded-full', done ? 'bg-success' : 'bg-agent animate-pulse')} />
          {done ? 'done' : 'live'}
        </span>
      </div>

      {/* log body */}
      <div ref={scrollRef} className="h-[18rem] overflow-y-auto px-3.5 py-3 font-mono text-[12.5px] leading-relaxed">
        <AnimatePresence initial={false}>
          {lines.map((line, i) => {
            const isLast = i === lastLine && !done
            return (
              <motion.div
                key={i}
                layout={!reduce}
                initial={reduce ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={reduce ? { duration: 0 } : { duration: dur.fast, ease: ease.out }}
                className="flex items-baseline gap-2.5 py-0.5"
              >
                <span className="select-none text-right text-white/25 tabular" style={{ minWidth: '1.6ch' }}>
                  {i + 1}
                </span>
                <span className="select-none text-agent">›</span>
                <span className="text-white/80">
                  {line}
                  {isLast && (
                    <motion.span
                      aria-hidden
                      className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 bg-agent align-middle"
                      animate={reduce ? undefined : { opacity: [1, 1, 0, 0] }}
                      transition={reduce ? undefined : { duration: 0.9, repeat: Infinity, ease: 'linear', times: [0, 0.5, 0.5, 1] }}
                    />
                  )}
                </span>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </div>
  )
}

// Features "crystallize" in as discrete cards beside the crawl, each with a
// one-shot success-tick draw and a popping count badge.
function FeatureCrystals({ items, count, reduce }: { items: KnowledgeItem[]; count: number; reduce: boolean }) {
  return (
    <Card className="flex flex-col p-0">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Sparkles className="h-4 w-4 text-agent" />
        <span className="text-sm font-medium text-muted-foreground">Features found</span>
        <CountBadge value={count} reduce={reduce} />
      </div>

      <div className="flex-1 space-y-2 p-3">
        <AnimatePresence initial={false}>
          {items.map((f) => (
            <motion.div
              key={f.id}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={reduce ? { duration: 0 } : springSoft}
              className="flex items-start gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 shadow-sm"
            >
              <TickDraw reduce={reduce} />
              <div className="min-w-0">
                <p className="text-sm font-medium leading-tight">{f.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{f.detail}</p>
              </div>
              <Badge variant="outline" className="ml-auto shrink-0 capitalize">
                {f.kind}
              </Badge>
            </motion.div>
          ))}
        </AnimatePresence>

        {items.length === 0 && (
          <div className="flex items-center gap-2 px-1 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Listening for features…
          </div>
        )}
      </div>
    </Card>
  )
}

// One-shot animated checkmark draw inside a success disc.
function TickDraw({ reduce }: { reduce: boolean }) {
  return (
    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
      {reduce ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <motion.path
            d="M5 12.5l4.5 4.5L19 7"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: dur.slow, ease: ease.out, delay: 0.08 }}
          />
        </svg>
      )}
    </span>
  )
}

// Count badge that scale-pops on each increment.
function CountBadge({ value, reduce }: { value: number; reduce: boolean }) {
  return (
    <span className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-agent/15 px-2 text-xs font-semibold text-agent tabular">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={reduce ? false : { scale: 0.5, opacity: 0, y: 3 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { scale: 0.5, opacity: 0, y: -3 }}
          transition={reduce ? { duration: 0 } : spring}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

// ── Review ───────────────────────────────────────────────────────────────────

function DiscoveryReview({ projectId }: { projectId: string }) {
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const { getProject, getKnowledge, setKnowledge, generatePlan } = useStore()
  const project = getProject(projectId)!

  // Seed the editable list from the store once, on mount.
  const [items, setItems] = useState<KnowledgeItem[]>(() => getKnowledge(projectId))
  const [generating, setGenerating] = useState(false)
  // id of the row whose title input should grab focus (the just-added one).
  const [focusId, setFocusId] = useState<string | null>(null)
  const nextId = useState(() => {
    let n = 0
    return () => `kn-new-${++n}`
  })[0]

  function patch(id: string, p: Partial<KnowledgeItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...p } : it)))
  }
  function remove(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id))
  }
  function add() {
    const id = nextId()
    setItems((prev) => [...prev, { id, kind: 'usecase', title: '', detail: '', included: true }])
    setFocusId(id)
  }

  function generate() {
    setKnowledge(projectId, items)
    setGenerating(true)
    window.setTimeout(() => {
      generatePlan(projectId)
      navigate(`/p/${projectId}/board`)
    }, 1300)
  }

  const includedCount = items.filter((i) => i.included).length
  const host = project.targetUrl.replace(/^https?:\/\//, '')
  const empty = items.length === 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Review what BlackBox learned</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Edit, remove, or add features from {host}. Only included items are turned into test cases.
          </p>
        </div>
        <PlanEstimate included={includedCount} reduce={!!reduce} />
      </div>

      {empty ? (
        <EmptyState
          icon={CircleSlash2}
          title="No features left to test"
          description="You've removed every feature. Add one back to generate a test plan, or keep at least one included item."
          action={
            <Button variant="outline" size="sm" onClick={add}>
              <Plus className="h-4 w-4" />
              Add a feature
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <motion.div layout={!reduce} className="divide-y divide-border">
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <FeatureRow
                  key={item.id}
                  item={item}
                  reduce={!!reduce}
                  autoFocus={item.id === focusId}
                  onFocused={() => setFocusId(null)}
                  onPatch={(p) => patch(item.id, p)}
                  onRemove={() => remove(item.id)}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        </Card>
      )}

      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={add} disabled={generating}>
          <Plus className="h-4 w-4" />
          Add feature
        </Button>
        <Button onClick={generate} disabled={generating || includedCount === 0}>
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating test plan…
            </>
          ) : (
            <>
              Generate test plan
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </div>

      {/* Polished hand-off overlay before navigating to the board. */}
      <GeneratingOverlay show={generating} count={includedCount} reduce={!!reduce} />
    </div>
  )
}

function FeatureRow({
  item,
  reduce,
  autoFocus,
  onFocused,
  onPatch,
  onRemove,
}: {
  item: KnowledgeItem
  reduce: boolean
  autoFocus: boolean
  onFocused: () => void
  onPatch: (p: Partial<KnowledgeItem>) => void
  onRemove: () => void
}) {
  const titleRef = useRef<HTMLInputElement>(null)

  // Auto-focus the freshly-added row's title input once it has sprung in.
  useEffect(() => {
    if (!autoFocus) return
    const el = titleRef.current
    if (el) {
      el.focus()
      onFocused()
    }
  }, [autoFocus, onFocused])

  return (
    <motion.div
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, height: 0 }}
      animate={{ opacity: item.included ? 1 : 0.5, height: 'auto' }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={reduce ? { duration: 0 } : { ...spring, opacity: { duration: dur.base } }}
      style={{ overflow: 'hidden' }}
      className="overflow-hidden"
    >
      {/* opacity dim driven by a 200ms transition (kept separate from layout). */}
      <div className={cn('flex items-start gap-3 p-3 transition-opacity duration-200')}>
        <Switch
          className="mt-1"
          checked={item.included}
          onCheckedChange={(v) => onPatch({ included: v })}
          aria-label={`Include "${item.title || 'untitled feature'}"`}
        />
        <div className="grid flex-1 gap-1.5">
          <div className="flex items-center gap-2">
            <Input
              ref={titleRef}
              value={item.title}
              placeholder="Feature title"
              onChange={(e) => onPatch({ title: e.target.value })}
              className="h-8 font-medium"
            />
            <Badge variant="outline" className="shrink-0 capitalize">
              {item.kind}
            </Badge>
          </div>
          <Input
            value={item.detail}
            placeholder="Short detail"
            onChange={(e) => onPatch({ detail: e.target.value })}
            className="h-8 text-muted-foreground"
          />
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="mt-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Remove "${item.title || 'untitled feature'}"`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </motion.div>
  )
}

// Live "{n} included → ~{n} test cases" estimate. The cases count tweens.
function PlanEstimate({ included, reduce }: { included: number; reduce: boolean }) {
  // Heuristic: a feature yields ~1.4 cases; round to keep it honest and stable.
  const cases = Math.max(included, Math.round(included * 1.4))
  return (
    <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm shadow-sm">
      <Sparkles className="h-3.5 w-3.5 text-agent" />
      <span className="font-medium tabular">
        <TweenNumber value={included} reduce={reduce} />
      </span>
      <span className="text-muted-foreground">included</span>
      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/60" />
      <span className="font-medium text-agent tabular">
        ~<TweenNumber value={cases} reduce={reduce} />
      </span>
      <span className="text-muted-foreground">test cases</span>
    </div>
  )
}

// Spring-tweened integer — animates between values, snaps when reduced-motion.
function TweenNumber({ value, reduce }: { value: number; reduce: boolean }) {
  const mv = useMotionValue(value)
  const sv = useSpring(mv, { stiffness: 220, damping: 26, mass: 0.6 })
  const rounded = useTransform(sv, (v) => Math.round(v))
  const [display, setDisplay] = useState(value)

  useEffect(() => {
    if (reduce) return
    mv.set(value)
    const unsub = rounded.on('change', (v) => setDisplay(v))
    return unsub
  }, [value, reduce, mv, rounded])

  return <>{reduce ? value : display}</>
}

// Full-screen polished generation beat before the board navigation fires.
function GeneratingOverlay({ show, count, reduce }: { show: boolean; count: number; reduce: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
          initial={reduce ? { opacity: 0 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: dur.base, ease: ease.out }}
          role="status"
          aria-live="polite"
        >
          <motion.div
            className="flex flex-col items-center gap-4 text-center"
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={reduce ? { duration: 0 } : { ...spring, delay: 0.04 }}
          >
            <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-grad-agent text-white shadow-lg">
              <Wand2 className="h-6 w-6" />
              {!reduce && (
                <motion.span
                  aria-hidden
                  className="absolute inset-0 rounded-2xl ring-2 ring-agent/50"
                  animate={{ opacity: [0.6, 0, 0.6], scale: [1, 1.25, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
            </span>
            <div>
              <p className="text-base font-semibold">Generating test plan…</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Turning {count} feature{count === 1 ? '' : 's'} into structured, executable test cases.
              </p>
            </div>
            <span className="flex gap-1.5" aria-hidden>
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full bg-agent"
                  animate={reduce ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
                  transition={reduce ? undefined : { duration: 0.9, repeat: Infinity, ease: 'easeInOut', delay: i * 0.15 }}
                />
              ))}
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
