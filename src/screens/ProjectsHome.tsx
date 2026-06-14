import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import {
  Plus,
  ExternalLink,
  Sparkles,
  PlayCircle,
  Box,
  Globe,
  Check,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import { useStore } from '@/lib/store'
import { seededProjectId } from '@/mock/data'
import type { Project, TestCase, CaseStatus } from '@/mock/data'
import { statusMeta } from '@/lib/status'
import { listContainer, listItem, spring, dur, ease } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { ProjectEditorDialog } from './ProjectEditorDialog'

const SAMPLE_URL = 'https://app.demo.store'

// The product thesis — surfaced persistently above the grid, not only in the hero.
const THESIS = 'QA that knows when to ask for help — escalating judgment calls to a human.'

// Status groups shown in the card's segmented bar, in narrative order.
const SEGMENT_ORDER: CaseStatus[] = ['pass', 'fail', 'needs_human', 'running', 'queued', 'manual']

// A well-formed http(s) URL with a host, e.g. https://app.example.com.
function isValidHttpUrl(value: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(value.trim())
  } catch {
    return false
  }
  return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0
}

export function ProjectsHome() {
  const { projects, createProject, getCases, updateProject, deleteProject, restartDiscovery } = useStore()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [url, setUrl] = useState(SAMPLE_URL)
  const [seeded, setSeeded] = useState(true)
  const [igniting, setIgniting] = useState(false)

  // Project targeted by the edit dialog / confirmation dialogs (null = closed).
  const [editing, setEditing] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)
  const [restarting, setRestarting] = useState<Project | null>(null)

  function confirmRestart() {
    if (!restarting) return
    const id = restarting.id
    restartDiscovery(id)
    setRestarting(null)
    navigate(`/p/${id}/setup`)
  }

  function confirmDelete() {
    if (!deleting) return
    deleteProject(deleting.id)
    setDeleting(null)
    toast('Project deleted')
  }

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

  // The seeded target is always valid; a custom target must be a well-formed
  // http(s) URL — we no longer silently fall back to SAMPLE_URL for a blank one.
  const urlValid = seeded || isValidHttpUrl(url)
  const canCreate = name.trim().length > 0 && urlValid

  function submit() {
    if (!canCreate || igniting) return
    const project = createProject({
      name: name.trim(),
      targetUrl: seeded ? SAMPLE_URL : url.trim(),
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

  // The "Watch the demo" CTA should land on a board that actually exists. Prefer
  // the seeded demo-store project; otherwise the first available project. If none
  // exists (the empty state), the hero hides the CTA entirely so it never
  // dead-ends to a "Project not found" board.
  const watchTarget = projects.find((p) => p.id === seededProjectId)?.id ?? projects[0]?.id

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      {projects.length === 0 ? (
        <FirstRunHero
          reduce={!!reduce}
          onNew={openDialog}
          onWatch={watchTarget ? () => navigate(`/p/${watchTarget}/board`) : undefined}
        />
      ) : (
        <>
          {/* Persistent thesis banner — the product's reason for being, kept in
              view above the grid (not only on the zero-projects hero). */}
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5">
            <span
              aria-hidden
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-grad-agent text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <p className="text-sm leading-snug text-muted-foreground">{THESIS}</p>
          </div>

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
                onEdit={() => setEditing(p)}
                onRestart={() => setRestarting(p)}
                onDelete={() => setDeleting(p)}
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
        urlValid={urlValid}
        canCreate={canCreate}
        igniting={igniting}
        onSubmit={submit}
        reduce={!!reduce}
      />

      <ProjectEditorDialog
        open={editing !== null}
        onOpenChange={(v) => !v && setEditing(null)}
        project={editing}
        onSubmit={(fields) => {
          if (editing) updateProject(editing.id, fields)
        }}
      />

      <RestartDiscoveryDialog
        project={restarting}
        onOpenChange={(v) => !v && setRestarting(null)}
        onConfirm={confirmRestart}
      />

      <DeleteProjectDialog
        project={deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}

// ── Restart-discovery confirmation ─────────────────────────────────────────────

function RestartDiscoveryDialog({
  project,
  onOpenChange,
  onConfirm,
}: {
  project: Project | null
  onOpenChange: (v: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={project !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Restart discovery for {project?.name}?</DialogTitle>
          <DialogDescription>
            This replaces the current plan and run history, then re-learns the app from scratch.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onConfirm}>
            <RotateCcw className="h-4 w-4" />
            Restart discovery
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── Delete confirmation ───────────────────────────────────────────────────────

function DeleteProjectDialog({
  project,
  onOpenChange,
  onConfirm,
}: {
  project: Project | null
  onOpenChange: (v: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={project !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {project?.name}?</DialogTitle>
          <DialogDescription>
            This removes its test cases and run history. This can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            <Trash2 className="h-4 w-4" />
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ── First-run hero ────────────────────────────────────────────────────────────

function FirstRunHero({
  reduce,
  onNew,
  onWatch,
}: {
  reduce: boolean
  onNew: () => void
  /** Omitted when no project exists to watch — the CTA is then hidden so it can't dead-end. */
  onWatch?: () => void
}) {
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
        {onWatch && (
          <Button size="lg" variant="ghost" onClick={onWatch}>
            <PlayCircle className="h-4 w-4" />
            Watch the 60-second demo
          </Button>
        )}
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
  onEdit,
  onRestart,
  onDelete,
}: {
  project: Project
  cases: TestCase[]
  reduce: boolean
  onOpen: () => void
  onEdit: () => void
  onRestart: () => void
  onDelete: () => void
}) {
  const { counts, total } = useMemo(() => deriveCounts(cases), [cases])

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
              <div className="flex shrink-0 items-center gap-1.5">
                {project.seeded && (
                  <Badge variant="default" className="shrink-0">
                    <Sparkles className="h-3 w-3" />
                    Seeded
                  </Badge>
                )}
                <ProjectCardMenu
                  projectName={project.name}
                  onEdit={onEdit}
                  onRestart={onRestart}
                  onDelete={onDelete}
                />
              </div>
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

// Per-card kebab menu. The trigger sits inside a stop-propagation wrapper so
// clicking/keying it never fires the card's navigate; menu items act on the row.
function ProjectCardMenu({
  projectName,
  onEdit,
  onRestart,
  onDelete,
}: {
  projectName: string
  onEdit: () => void
  onRestart: () => void
  onDelete: () => void
}) {
  return (
    <DropdownMenu>
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="contents"
      >
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            aria-label={`Actions for ${projectName}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
      </div>
      <DropdownMenuContent
        align="end"
        onClick={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="h-4 w-4" />
          Edit details
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onRestart}>
          <RotateCcw className="h-4 w-4" />
          Restart discovery
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={onDelete}
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
          Delete project
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Thin segmented status bar. Pure transform/opacity-free width fills.
 *
 * Non-color cues (P2-6): the whole bar is a `role="img"` with a descriptive
 * `aria-label` for screen readers, and a hairline divider (`border-background`)
 * separates adjacent segments so they're distinguishable by shape, not hue
 * alone. The labelled, numbered text legend below it (in ProjectCard) is the
 * primary non-color readout. Dividers are static, so reduced-motion is unaffected.
 */
function StatusBar({ counts, total, reduce }: { counts: Record<CaseStatus, number>; total: number; reduce: boolean }) {
  const segments = SEGMENT_ORDER.filter((s) => counts[s] > 0)
  return (
    <div
      className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="img"
      aria-label={segments.map((s) => `${counts[s]} ${statusMeta[s].label}`).join(', ')}
    >
      {segments.map((s, i) => {
        const pct = (counts[s] / total) * 100
        return (
          <motion.span
            key={s}
            className={cn(
              'h-full',
              statusMeta[s].dot,
              // hairline gap between adjacent segments — a non-color boundary cue
              i > 0 && 'border-l border-background',
            )}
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
  urlValid,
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
  urlValid: boolean
  canCreate: boolean
  igniting: boolean
  onSubmit: () => void
  reduce: boolean
}) {
  // Only surface the inline error once the user has typed something — an empty
  // field shouldn't read as an error the moment the dialog opens.
  const showUrlError = !seeded && url.trim().length > 0 && !urlValid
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
              type="url"
              inputMode="url"
              placeholder="https://…"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={seeded}
              aria-invalid={showUrlError || undefined}
              aria-describedby={showUrlError ? 'proj-url-error' : undefined}
              className={cn(showUrlError && 'border-destructive focus-visible:ring-destructive')}
            />
            {showUrlError && (
              <p id="proj-url-error" className="text-xs text-destructive">
                Enter a full URL starting with http:// or https://
              </p>
            )}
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
 * Counts come ONLY from real store cases. We deliberately do NOT parse the
 * project's `lastRun` summary string: a card must never claim counts (e.g.
 * "8 Passed") that the board can't actually show. Seeded projects without
 * generated cases fall through to total === 0 → the card's "No runs yet" state.
 */
function deriveCounts(cases: TestCase[]): { counts: Record<CaseStatus, number>; total: number } {
  const counts = { ...EMPTY_COUNTS }
  for (const c of cases) counts[c.status] += 1
  return { counts, total: cases.length }
}
