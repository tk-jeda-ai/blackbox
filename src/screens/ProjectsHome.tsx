import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { Plus, ExternalLink, Sparkles, PlayCircle, Box, Globe, Check } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { useStore } from '@/lib/store'
import type { Project, TestCase, CaseStatus } from '@/mock/data'
import { statusMeta } from '@/lib/status'
import { listContainer, listItem, spring, dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'

const SAMPLE_URL = 'https://app.demo.store'

// Status groups shown in the card's segmented bar, in narrative order.
const SEGMENT_ORDER: CaseStatus[] = ['pass', 'fail', 'needs_human', 'running', 'queued', 'manual']

export function ProjectsHome() {
  const { projects, createProject, getCases } = useStore()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [url, setUrl] = useState(SAMPLE_URL)
  const [seeded, setSeeded] = useState(true)
  const [igniting, setIgniting] = useState(false)

  function chooseSeeded(next: boolean) {
    setSeeded(next)
    setUrl(next ? SAMPLE_URL : '')
  }

  function resetForm() {
    setName('')
    setUrl(SAMPLE_URL)
    setSeeded(true)
    setIgniting(false)
  }

  const canCreate = name.trim().length > 0

  function submit() {
    if (!canCreate || igniting) return
    const project = createProject({
      name: name.trim(),
      targetUrl: url.trim() || SAMPLE_URL,
      seeded,
    })
    // brief "ignition" beat before navigating, so the create feels intentional
    setIgniting(true)
    const go = () => {
      setOpen(false)
      resetForm()
      navigate(`/p/${project.id}/setup`)
    }
    if (reduce) go()
    else window.setTimeout(go, 380)
  }

  function openDialog() {
    resetForm()
    setOpen(true)
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      {projects.length === 0 ? (
        <FirstRunHero reduce={!!reduce} onNew={openDialog} onWatch={() => navigate('/p/demo-store/board')} />
      ) : (
        <>
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Point BlackBox at a product, let Opus discover it, then test with AI agents and humans on one board.
              </p>
            </div>
            <Button onClick={openDialog} className="shrink-0">
              <Plus className="h-4 w-4" />
              New project
            </Button>
          </div>

          <motion.div
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            variants={listContainer}
            initial={reduce ? false : 'hidden'}
            animate="show"
          >
            {projects.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                cases={getCases(p.id)}
                reduce={!!reduce}
                onOpen={() => navigate(`/p/${p.id}/board`)}
              />
            ))}
          </motion.div>
        </>
      )}

      <NewProjectDialog
        open={open}
        onOpenChange={setOpen}
        name={name}
        setName={setName}
        url={url}
        setUrl={setUrl}
        seeded={seeded}
        chooseSeeded={chooseSeeded}
        canCreate={canCreate}
        igniting={igniting}
        onSubmit={submit}
        reduce={!!reduce}
      />
    </div>
  )
}

// ── First-run hero ────────────────────────────────────────────────────────────

function FirstRunHero({ reduce, onNew, onWatch }: { reduce: boolean; onNew: () => void; onWatch: () => void }) {
  return (
    <motion.div
      className="flex flex-col items-center px-4 py-16 text-center sm:py-24"
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: dur.reveal, ease: ease.out }}
    >
      {/* gradient Box mark with a gentle ambient float — the only idle/looping motion */}
      <div className="relative mb-8">
        <span
          aria-hidden
          className="absolute inset-0 -z-10 rounded-3xl bg-grad-agent opacity-30 blur-2xl"
        />
        <motion.div
          className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-grad-agent text-white shadow-lg"
          animate={reduce ? undefined : { y: [0, -7, 0] }}
          transition={reduce ? undefined : { duration: 4.5, ease: 'easeInOut', repeat: Infinity }}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/25"
            style={{ maskImage: 'linear-gradient(to bottom, black, transparent)' }}
          />
          <Box className="relative h-9 w-9" strokeWidth={2} />
        </motion.div>
      </div>

      <h1 className="max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        QA that knows when to ask for help.
      </h1>
      <p className="mt-4 max-w-xl text-balance text-base leading-relaxed text-muted-foreground">
        Point BlackBox at a product and Opus discovers its features, drafts a test plan, and runs the cases
        in a real browser — escalating the judgment calls to a human on the same board.
      </p>

      <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
        <Button size="lg" onClick={onNew}>
          <Plus className="h-4 w-4" />
          New project
        </Button>
        <Button size="lg" variant="ghost" onClick={onWatch}>
          <PlayCircle className="h-4 w-4" />
          Watch the 60-second demo
        </Button>
      </div>
    </motion.div>
  )
}

// ── Project card ──────────────────────────────────────────────────────────────

function ProjectCard({
  project,
  cases,
  reduce,
  onOpen,
}: {
  project: Project
  cases: TestCase[]
  reduce: boolean
  onOpen: () => void
}) {
  const { counts, total } = useMemo(() => deriveCounts(project, cases), [project, cases])

  return (
    <motion.div variants={listItem}>
      <motion.div
        whileHover={reduce ? undefined : { y: -2 }}
        transition={spring}
        className="h-full"
      >
        <Card
          role="button"
          tabIndex={0}
          onClick={onOpen}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onOpen()
            }
          }}
          className="group h-full cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold leading-tight">{project.name}</span>
              {project.seeded && (
                <Badge variant="default" className="shrink-0">
                  <Sparkles className="h-3 w-3" />
                  Seeded
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <ExternalLink className="h-3 w-3 shrink-0" />
              <span className="truncate">{project.targetUrl.replace(/^https?:\/\//, '')}</span>
            </div>
          </CardHeader>

          <CardContent className="pt-0">
            {total > 0 ? (
              <div className="space-y-2.5">
                <StatusBar counts={counts} total={total} reduce={reduce} />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {SEGMENT_ORDER.filter((s) => counts[s] > 0).map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5">
                      <span className={cn('h-1.5 w-1.5 rounded-full', statusMeta[s].dot)} />
                      <span className="tabular font-medium text-foreground">{counts[s]}</span>
                      {statusMeta[s].label}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                No runs yet — open to discover features and generate a plan.
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  )
}

/** Thin segmented status bar. Pure transform/opacity-free width fills. */
function StatusBar({ counts, total, reduce }: { counts: Record<CaseStatus, number>; total: number; reduce: boolean }) {
  const segments = SEGMENT_ORDER.filter((s) => counts[s] > 0)
  return (
    <div
      className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={segments.map((s) => `${counts[s]} ${statusMeta[s].label}`).join(', ')}
    >
      {segments.map((s) => {
        const pct = (counts[s] / total) * 100
        return (
          <motion.span
            key={s}
            className={cn('h-full', statusMeta[s].dot)}
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: dur.slow, ease: ease.out }}
          />
        )
      })}
    </div>
  )
}

// ── New project dialog ────────────────────────────────────────────────────────

function NewProjectDialog({
  open,
  onOpenChange,
  name,
  setName,
  url,
  setUrl,
  seeded,
  chooseSeeded,
  canCreate,
  igniting,
  onSubmit,
  reduce,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  setName: (v: string) => void
  url: string
  setUrl: (v: string) => void
  seeded: boolean
  chooseSeeded: (v: boolean) => void
  canCreate: boolean
  igniting: boolean
  onSubmit: () => void
  reduce: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Name it, then choose where BlackBox should run.</DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-4 py-1"
          onSubmit={(e) => {
            e.preventDefault()
            onSubmit()
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="proj-name">Project name</Label>
            <Input
              id="proj-name"
              placeholder="e.g. Checkout revamp"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">Target</legend>
            <div className="grid grid-cols-2 gap-2.5">
              <SourceCard
                icon={Sparkles}
                title="Seeded sample"
                description="app.demo.store, throwaway creds"
                selected={seeded}
                onSelect={() => chooseSeeded(true)}
              />
              <SourceCard
                icon={Globe}
                title="Your own URL"
                description="Point at any web app"
                selected={!seeded}
                onSelect={() => chooseSeeded(false)}
              />
            </div>
          </fieldset>

          <div className="grid gap-1.5">
            <Label htmlFor="proj-url">Target URL</Label>
            <Input
              id="proj-url"
              placeholder="https://…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={seeded}
            />
          </div>

          {/* submit is inside the form so Enter works; hidden so layout uses DialogFooter */}
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden disabled={!canCreate || igniting} />
        </form>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={!canCreate || igniting} className="relative overflow-hidden">
            <AnimatePresence initial={false} mode="wait">
              {igniting ? (
                <motion.span
                  key="igniting"
                  className="inline-flex items-center gap-2"
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: dur.fast, ease: ease.out }}
                >
                  <Sparkles className="h-4 w-4" />
                  Creating…
                </motion.span>
              ) : (
                <motion.span
                  key="idle"
                  className="inline-flex items-center gap-2"
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: dur.fast, ease: ease.out }}
                >
                  Create project
                </motion.span>
              )}
            </AnimatePresence>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SourceCard({
  icon: Icon,
  title,
  description,
  selected,
  onSelect,
}: {
  icon: LucideIcon
  title: string
  description: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'group relative flex flex-col items-start gap-1 rounded-xl border bg-card p-3 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        selected
          ? 'border-primary bg-primary/5 ring-1 ring-primary'
          : 'border-border hover:border-muted-foreground/40 hover:bg-accent/50',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute right-2.5 top-2.5 flex h-4 w-4 items-center justify-center rounded-full transition-opacity',
          selected ? 'bg-primary text-primary-foreground opacity-100' : 'opacity-0',
        )}
      >
        <Check className="h-3 w-3" strokeWidth={3} />
      </span>
      <Icon className={cn('h-4 w-4', selected ? 'text-primary' : 'text-muted-foreground')} />
      <span className="text-sm font-medium leading-tight">{title}</span>
      <span className="text-xs leading-snug text-muted-foreground">{description}</span>
    </button>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const EMPTY_COUNTS: Record<CaseStatus, number> = {
  queued: 0, running: 0, pass: 0, fail: 0, needs_human: 0, manual: 0,
}

/**
 * Prefer real case counts from the store; fall back to parsing the project's
 * `lastRun` summary string (e.g. "5 passed · 1 failed · 1 needs human").
 */
function deriveCounts(project: Project, cases: TestCase[]): { counts: Record<CaseStatus, number>; total: number } {
  if (cases.length > 0) {
    const counts = { ...EMPTY_COUNTS }
    for (const c of cases) counts[c.status] += 1
    return { counts, total: cases.length }
  }
  return parseLastRun(project.lastRun)
}

function parseLastRun(lastRun?: string): { counts: Record<CaseStatus, number>; total: number } {
  const counts = { ...EMPTY_COUNTS }
  if (!lastRun) return { counts, total: 0 }
  const num = (re: RegExp) => {
    const m = lastRun.match(re)
    return m ? Number(m[1]) : 0
  }
  counts.pass = num(/(\d+)\s*pass/i)
  counts.fail = num(/(\d+)\s*fail/i)
  counts.needs_human = num(/(\d+)\s*needs?\s*human/i)
  const total = counts.pass + counts.fail + counts.needs_human
  return { counts, total }
}
