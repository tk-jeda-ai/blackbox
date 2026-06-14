import { useCallback, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { motion, useReducedMotion } from 'motion/react'
import {
  Play,
  Loader2,
  ExternalLink,
  ChevronDown,
  Bot,
  LayoutGrid,
  Radio,
  RotateCcw,
  Siren,
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Search,
  ArrowUpDown,
  X,
  Square,
  RefreshCw,
  UserCheck,
  AlertTriangle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { StatusPill } from '@/components/shared/StatusPill'
import { AssigneeChip } from '@/components/shared/AssigneeChip'
import { ConfidenceTag } from '@/components/shared/ConfidenceTag'
import { EvidenceThumb } from '@/components/shared/EvidenceThumb'
import { StatusCounters } from '@/components/shared/StatusCounters'
import { EmptyState } from '@/components/shared/EmptyState'
import { CaseDetailSheet } from './board/CaseDetailSheet'
import { LiveRunTheater } from './board/LiveRunTheater'
import { CaseEditorDialog } from './board/CaseEditorDialog'
import { useStore } from '@/lib/store'
import { useRunEngine } from '@/hooks/useRunEngine'
import type { RunLive } from '@/hooks/useRunEngine'
import { statusMeta, counterOrder } from '@/lib/status'
import { spring } from '@/lib/motion'
import type { Assignee, CaseStatus, Priority, TestCase } from '@/mock/data'
import { cn } from '@/lib/utils'

type EditorValues = {
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: Assignee
}

type EditorState =
  | { open: false; mode: 'create' | 'edit'; editing: TestCase | null }
  | { open: true; mode: 'create'; editing: null }
  | { open: true; mode: 'edit'; editing: TestCase }

// Shared roster — consumed by the reassign menu and the bulk bar. The case
// editor keeps its own copy until a store-backed team exists (P2-9).
const AI_AGENTS = ['Agent Atlas', 'Agent Beacon']
const HUMANS = ['Priya N.', 'Sam K.']

const isTerminal = (s: TestCase['status']) => s === 'pass' || s === 'fail' || s === 'needs_human'

// Provenance: the data lane stamps `resolvedBy: 'human'` on human resolutions
// (the field is a plain 'ai' | 'human' marker — no name). When set, surface the
// resolver's display name from the case's human assignee, else a generic label.
function resolvedHumanOf(c: TestCase): string | null {
  if (c.resolvedBy !== 'human') return null
  return c.assignee.type === 'human' ? c.assignee.name : 'a human'
}

// True when a pass landed with no evidence to back it — never show a bare green
// (P1-9 ⇄ P0-4). A human-resolved pass counts as evidenced (the human is the proof).
function isUnverifiedPass(c: TestCase): boolean {
  if (c.status !== 'pass') return false
  if (resolvedHumanOf(c)) return false
  const hasReasons = !!c.reasons && c.reasons.length > 0
  return !c.screenshot && !hasReasons && c.confidence === undefined
}

// ── Filter / search / sort (P1-1) ────────────────────────────────────────────
type SortKey = 'default' | 'confidence' | 'priority' | 'status'

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 }
const STATUS_RANK: Record<CaseStatus, number> = counterOrder.reduce(
  (acc, s, i) => ({ ...acc, [s]: i }),
  {} as Record<CaseStatus, number>,
)

const SORT_LABELS: Record<SortKey, string> = {
  default: 'Default order',
  confidence: 'Confidence',
  priority: 'Priority',
  status: 'Status',
}

export function Board() {
  const { id = '' } = useParams()
  const { getProject, getCases, getKnowledge, reassign, updateCase, addAudit, createCase, updateCaseFields, deleteCase } =
    useStore()
  const project = getProject(id)
  const cases = getCases(id)
  const engine = useRunEngine(id, project?.targetUrl ?? '')
  const { run, start, respond, reset, isRunning } = engine

  const [openId, setOpenId] = useState<string | null>(null)
  const [theaterOpen, setTheaterOpen] = useState(false)
  const [editor, setEditor] = useState<EditorState>({ open: false, mode: 'create', editing: null })
  const [confirmRerun, setConfirmRerun] = useState(false)

  // Board-level filter/search/sort state (P1-1).
  const [statusFilter, setStatusFilter] = useState<Set<CaseStatus>>(() => new Set())
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('default')

  // Bulk selection (P1-10).
  const [selected, setSelected] = useState<Set<string>>(() => new Set())

  // Track the run number so re-runs are auditable run boundaries (P1-2).
  const runCountRef = useRef(0)

  // Restore focus to the triggering row when the detail Sheet closes (P1-15).
  const lastTriggerRef = useRef<string | null>(null)

  const selectedCase = cases.find((c) => c.id === openId) ?? null

  // ── Filtered + searched + sorted view (P1-1) ───────────────────────────────
  // (Computed before any early return so hook order stays stable.)
  const visibleCases = useMemo(() => {
    const q = query.trim().toLowerCase()
    let rows = cases
    if (statusFilter.size > 0) rows = rows.filter((c) => statusFilter.has(c.status))
    if (q) rows = rows.filter((c) => c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
    if (sort !== 'default') {
      rows = [...rows].sort((a, b) => {
        if (sort === 'confidence') return (b.confidence ?? -1) - (a.confidence ?? -1)
        if (sort === 'priority') return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
        return STATUS_RANK[a.status] - STATUS_RANK[b.status]
      })
    }
    return rows
  }, [cases, statusFilter, query, sort])

  // Selection is scoped to what's actually loaded; prune ids that vanished
  // (deleted) using the adjust-state-during-render pattern keyed on the id set —
  // no effect, no set-state-in-effect. (React's "adjust state on prop change".)
  const caseIdsKey = cases.map((c) => c.id).join(',')
  const [prevIdsKey, setPrevIdsKey] = useState(caseIdsKey)
  if (caseIdsKey !== prevIdsKey) {
    setPrevIdsKey(caseIdsKey)
    if (selected.size > 0) {
      const live = new Set(caseIdsKey ? caseIdsKey.split(',') : [])
      let changed = false
      const next = new Set<string>()
      for (const sid of selected) {
        if (live.has(sid)) next.add(sid)
        else changed = true
      }
      if (changed) setSelected(next)
    }
  }

  const toggleStatusFilter = useCallback((status: CaseStatus) => {
    setStatusFilter((prev) => {
      const next = new Set(prev)
      if (next.has(status)) next.delete(status)
      else next.add(status)
      return next
    })
  }, [])

  const clearFilters = useCallback(() => {
    setStatusFilter(new Set())
    setQuery('')
    setSort('default')
  }, [])

  if (!project) return <div className="px-6 py-10 text-sm text-muted-foreground">Project not found.</div>

  const aiCases = cases.filter((c) => c.assignee.type === 'ai')
  const queuedAi = aiCases.filter((c) => c.status === 'queued').length
  const failedAi = aiCases.filter((c) => c.status === 'fail')

  const hasRun = run.order.length > 0
  const allAiTerminal = aiCases.length > 0 && aiCases.every((c) => isTerminal(c.status))
  // Re-run is offered once there's nothing left queued and the previous run wound down.
  const canRerun = !isRunning && queuedAi === 0 && (run.finished || allAiTerminal) && aiCases.length > 0

  // A row left 'running' while no engine run is active is orphaned — surface a
  // reconcile affordance (P0-1).
  const orphanRunning = !isRunning && cases.some((c) => c.status === 'running')

  // ── Derived subtitle (P2-1) ────────────────────────────────────────────────
  const includedFeatures = getKnowledge(id).filter((k) => k.included).length
  const subtitle =
    cases.length === 0
      ? null
      : includedFeatures > 0
        ? `${cases.length} test ${cases.length === 1 ? 'case' : 'cases'} across ${includedFeatures} discovered ${includedFeatures === 1 ? 'feature' : 'features'}.`
        : `${cases.length} test ${cases.length === 1 ? 'case' : 'cases'} on the board.`

  const filtersActive = statusFilter.size > 0 || query.trim().length > 0 || sort !== 'default'

  function openDetail(caseId: string) {
    lastTriggerRef.current = caseId
    setOpenId(caseId)
  }

  function closeDetail() {
    const trigger = lastTriggerRef.current
    setOpenId(null)
    // Return focus to the row's open-detail button (P1-15).
    if (trigger) {
      requestAnimationFrame(() => {
        document.getElementById(`open-${trigger}`)?.focus()
      })
    }
  }

  function runAgents() {
    runCountRef.current += 1
    const n = runCountRef.current
    // Dispatch the WHOLE queued AI set — including any judgment case (the money
    // shot). start() filters to queued AI; nothing here filters out needs_human
    // candidates (they're queued with expectedOutcome 'needs_human'). (P0-5)
    start()
    setTheaterOpen(true)
    addAudit(id, { kind: 'ran', text: `Run #${n} started — ${queuedAi} AI ${queuedAi === 1 ? 'case' : 'cases'} dispatched` })
    toast('AI agents dispatched', { description: `${queuedAi} ${queuedAi === 1 ? 'case' : 'cases'} queued for execution.` })
  }

  // Requeue a specific id set without blanking prior evidence until the run
  // actually re-executes the row (P1-2). Status flips to 'queued'; confidence and
  // screenshot are preserved so the report doesn't zero out mid-rerun.
  function requeue(ids: string[]) {
    for (const cid of ids) updateCase(id, cid, { status: 'queued', reasons: [] })
  }

  function rerunAgents() {
    runCountRef.current += 1
    const n = runCountRef.current
    const ids = aiCases.map((c) => c.id)
    addAudit(id, { kind: 'ran', text: `Run #${n} — re-running ${ids.length} AI ${ids.length === 1 ? 'case' : 'cases'} (prior verdicts cleared)` })
    reset()
    requeue(ids)
    // Let the store/run-engine see the requeued cases before sequencing again.
    requestAnimationFrame(() => {
      start()
      setTheaterOpen(true)
      toast('Re-running AI agents', { description: `${ids.length} ${ids.length === 1 ? 'case' : 'cases'} requeued.` })
    })
  }

  // Scoped re-run for a single row or the failed set (P1-3). Requeue only the
  // selected ids, then start — the engine picks up exactly the queued AI cases.
  function rerunIds(ids: string[]) {
    const aiIds = ids.filter((cid) => {
      const c = cases.find((x) => x.id === cid)
      return c?.assignee.type === 'ai'
    })
    if (aiIds.length === 0) return
    runCountRef.current += 1
    const n = runCountRef.current
    addAudit(id, { kind: 'ran', text: `Run #${n} — re-running ${aiIds.length} selected AI ${aiIds.length === 1 ? 'case' : 'cases'}` })
    requeue(aiIds)
    requestAnimationFrame(() => {
      start()
      setTheaterOpen(true)
      toast('Re-running selected cases', { description: `${aiIds.length} ${aiIds.length === 1 ? 'case' : 'cases'} requeued.` })
    })
  }

  // Reconcile an orphaned 'running' row via the engine's reset/abort path (P0-1).
  // Aborts any lingering timers, then flips stuck rows back to queued so the run
  // can be re-dispatched cleanly.
  function reconcileOrphans() {
    abortRun()
    for (const c of cases) {
      if (c.status === 'running') updateCase(id, c.id, { status: 'queued' })
    }
    toast('Run reconciled', { description: 'Stuck cases returned to the queue.' })
  }

  // Explicit Abort (P2-2): prefer the engine's abort if the run-engine lane added
  // one; otherwise fall back to reset() (both cancel timers and clear the run).
  function abortRun() {
    const e = engine as typeof engine & { abort?: () => void }
    if (typeof e.abort === 'function') e.abort()
    else reset()
  }

  function abortAndHide() {
    abortRun()
    setTheaterOpen(false)
    toast('Run aborted', { description: 'Browser session released; pending cases stopped.' })
  }

  // Resolve a human-owned case — escalated OR manual (P0-3). Preserves provenance:
  // we record a HUMAN resolution and DO NOT stamp confidence:1 as an agent verdict.
  // The prior agent confidence is kept untouched so the report can show
  // "Human-resolved (agent was 0.42)" (P0-2). The data lane reads `resolvedBy`.
  function handleResolve(caseId: string, verdict: 'pass' | 'fail', note: string) {
    const c = cases.find((x) => x.id === caseId)
    const reasons = [
      `Resolved by a human as ${verdict === 'pass' ? 'pass' : 'fail'}`,
      ...(note ? [`Note: ${note}`] : []),
      ...(c?.reasons ?? []),
    ]
    const resolverName =
      c && c.assignee.type === 'human' ? c.assignee.name : HUMANS[0]
    // NOTE: no `confidence` in the patch — keep whatever the agent recorded, so
    // the report can read "Human-resolved (agent was 42%)" not "Agent @100%".
    const patch: Partial<TestCase> = {
      status: verdict,
      reasons,
      resolvedBy: 'human',
    }
    updateCase(id, caseId, patch)
    addAudit(id, {
      kind: 'resolved',
      caseId,
      text: `${caseId} resolved by a human (${resolverName}) as ${verdict}${note ? ` — “${note}”` : ''}`,
    })
    toast.success(`${caseId} resolved as ${verdict}`)
    closeDetail()
  }

  function openCreate() {
    setEditor({ open: true, mode: 'create', editing: null })
  }

  function openEdit(row: TestCase) {
    setEditor({ open: true, mode: 'edit', editing: row })
  }

  function handleEditorSubmit(values: EditorValues) {
    if (editor.mode === 'edit' && editor.editing) {
      const targetId = editor.editing.id
      updateCaseFields(id, targetId, values)
      toast.success(`${targetId} updated`)
    } else {
      const created = createCase(id, values)
      toast.success(`${created.id} added`, { description: `“${created.title}”` })
    }
  }

  function handleDelete(row: TestCase) {
    if (row.status === 'running') return // never delete a case mid-run
    deleteCase(id, row.id)
    if (openId === row.id) setOpenId(null)
    toast(`${row.id} deleted`, { description: `“${row.title}” removed from the board.` })
  }

  // ── Bulk actions (P1-10) ───────────────────────────────────────────────────
  const selectedRows = cases.filter((c) => selected.has(c.id))
  const selectedRunnable = selectedRows.filter((c) => c.assignee.type === 'ai' && c.status !== 'running')

  function toggleSelect(caseId: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(caseId)) next.delete(caseId)
      else next.add(caseId)
      return next
    })
  }

  function toggleSelectAll() {
    setSelected((prev) =>
      prev.size === visibleCases.length && visibleCases.length > 0
        ? new Set()
        : new Set(visibleCases.map((c) => c.id)),
    )
  }

  function bulkReassign(assignee: Assignee) {
    for (const c of selectedRows) reassign(id, c.id, assignee)
    toast.success(`${selectedRows.length} ${selectedRows.length === 1 ? 'case' : 'cases'} reassigned`, {
      description: `Now owned by ${assignee.name}.`,
    })
    setSelected(new Set())
  }

  function bulkRun() {
    const ids = selectedRunnable.map((c) => c.id)
    if (ids.length === 0) return
    rerunIds(ids)
    setSelected(new Set())
  }

  function bulkDelete() {
    const deletable = selectedRows.filter((c) => c.status !== 'running')
    for (const c of deletable) {
      deleteCase(id, c.id)
      if (openId === c.id) setOpenId(null)
    }
    toast(`${deletable.length} ${deletable.length === 1 ? 'case' : 'cases'} deleted`)
    setSelected(new Set())
  }

  const primaryDisabled = isRunning || queuedAi === 0
  const allVisibleSelected = visibleCases.length > 0 && selected.size === visibleCases.length

  return (
    <div className="px-6 py-6">
      {/* Screen-reader live announcer for status transitions + run summary (P0-7) */}
      <BoardAnnouncer cases={cases} run={run} />

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">{project.name}</h1>
          <a
            className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background rounded-sm"
            href={project.targetUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {project.targetUrl}
          </a>
          {subtitle && <p className="mt-1 max-w-xl text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            New test case
          </Button>
          {(isRunning || hasRun) && (
            <Button variant="outline" onClick={() => setTheaterOpen(true)}>
              <Radio className={cn('h-4 w-4', isRunning && 'text-agent')} />
              Watch live
            </Button>
          )}
          {failedAi.length > 0 && !isRunning && (
            <Button variant="outline" onClick={() => rerunIds(failedAi.map((c) => c.id))}>
              <RefreshCw className="h-4 w-4" />
              Re-run failed ({failedAi.length})
            </Button>
          )}
          {canRerun ? (
            <Button variant="secondary" onClick={() => setConfirmRerun(true)}>
              <RotateCcw className="h-4 w-4" />
              Re-run AI agents
            </Button>
          ) : (
            <Button onClick={runAgents} disabled={primaryDisabled}>
              {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {isRunning ? 'Running…' : `Run AI agents${queuedAi ? ` (${queuedAi})` : ''}`}
            </Button>
          )}
        </div>
      </div>

      {/* Persistent on-board run indicator when the theater is closed mid-run (P0-1) */}
      {isRunning && !theaterOpen && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-agent/30 bg-agent/10 px-3.5 py-2.5 text-sm"
        >
          <Radio className="h-4 w-4 shrink-0 animate-pulse text-agent" />
          <span className="font-medium text-foreground">A run is still executing in the background.</span>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => setTheaterOpen(true)}>
              <Radio className="h-3.5 w-3.5" />
              Watch live
            </Button>
            <Button size="sm" variant="ghost" onClick={abortAndHide}>
              <Square className="h-3.5 w-3.5" />
              Abort
            </Button>
          </div>
        </div>
      )}

      {/* Orphaned 'running' reconcile (P0-1) */}
      {orphanRunning && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
          <span className="font-medium text-foreground">A case is stuck “Running” with no active run.</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={reconcileOrphans}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reconcile
          </Button>
        </div>
      )}

      <StatusCounters cases={cases} className="mb-3" />

      {/* Status filter pills — toggle client-side filters (P1-1) */}
      {cases.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {counterOrder.map((status) => {
            const meta = statusMeta[status]
            const on = statusFilter.has(status)
            const count = cases.filter((c) => c.status === status).length
            if (count === 0 && !on) return null
            return (
              <button
                key={status}
                type="button"
                aria-pressed={on}
                onClick={() => toggleStatusFilter(status)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  on
                    ? 'border-primary/40 bg-primary/10 text-foreground'
                    : 'border-border bg-card text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
                {meta.label}
                <span className="tabular-nums">{count}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Search + sort controls (P1-1) */}
      {cases.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search test cases by title or id"
              placeholder="Search cases…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <ArrowUpDown className="h-3.5 w-3.5" />
                Sort: {SORT_LABELS[sort]}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Sort by</DropdownMenuLabel>
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <DropdownMenuItem key={key} onSelect={() => setSort(key)}>
                  {SORT_LABELS[key]}
                  {sort === key && <Badge variant="muted" className="ml-auto">On</Badge>}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-3.5 w-3.5" />
              Clear
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground">
            {visibleCases.length === cases.length
              ? `${cases.length} ${cases.length === 1 ? 'case' : 'cases'}`
              : `${visibleCases.length} of ${cases.length}`}
          </span>
        </div>
      )}

      {cases.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title="No test cases yet"
          description="Run discovery and generate a test plan to populate the board."
        />
      ) : visibleCases.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching cases"
          description="No test cases match the current filter or search."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          {/* Responsive grid: a real table on md+, stacked cards below it (P1-15). */}
          <table className="hidden w-full border-collapse text-sm md:table">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="w-10 px-3 py-2.5 font-medium">
                  <input
                    type="checkbox"
                    aria-label={allVisibleSelected ? 'Deselect all cases' : 'Select all cases'}
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 cursor-pointer rounded border-border accent-primary"
                  />
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Test case</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Assignee</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Result</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Proof</th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleCases.map((c) => (
                <CaseRow
                  key={c.id}
                  testCase={c}
                  selected={selected.has(c.id)}
                  onToggleSelect={() => toggleSelect(c.id)}
                  onOpen={() => openDetail(c.id)}
                  onReassign={(a) => reassign(id, c.id, a)}
                  onEdit={() => openEdit(c)}
                  onDelete={() => handleDelete(c)}
                  onRerun={() => rerunIds([c.id])}
                  canRerun={!isRunning}
                />
              ))}
            </tbody>
          </table>

          {/* Stacked card layout under md (P1-15) */}
          <ul className="divide-y divide-border md:hidden">
            {visibleCases.map((c) => (
              <CaseCard
                key={c.id}
                testCase={c}
                selected={selected.has(c.id)}
                onToggleSelect={() => toggleSelect(c.id)}
                onOpen={() => openDetail(c.id)}
                onReassign={(a) => reassign(id, c.id, a)}
                onEdit={() => openEdit(c)}
                onDelete={() => handleDelete(c)}
                onRerun={() => rerunIds([c.id])}
                canRerun={!isRunning}
              />
            ))}
          </ul>
        </div>
      )}

      {/* Sticky bulk action bar (P1-10) */}
      {selected.size > 0 && (
        <div className="pointer-events-none sticky bottom-4 z-20 mt-4 flex justify-center">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/95 px-3 py-2 shadow-lg backdrop-blur">
            <span className="px-1 text-sm font-medium">
              {selected.size} selected
            </span>
            <Separator />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline">
                  <UserCheck className="h-3.5 w-3.5" />
                  Assign to…
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>AI agents</DropdownMenuLabel>
                {AI_AGENTS.map((name) => (
                  <DropdownMenuItem key={name} onSelect={() => bulkReassign({ type: 'ai', name })}>
                    <Bot className="h-3.5 w-3.5" />
                    {name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Humans</DropdownMenuLabel>
                {HUMANS.map((name) => (
                  <DropdownMenuItem key={name} onSelect={() => bulkReassign({ type: 'human', name })}>
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-foreground/15 text-[8px] font-semibold">
                      {name.split(' ').map((p) => p[0]).join('')}
                    </span>
                    {name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" variant="outline" onClick={bulkRun} disabled={selectedRunnable.length === 0}>
              <Play className="h-3.5 w-3.5" />
              Run selected{selectedRunnable.length ? ` (${selectedRunnable.length})` : ''}
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={bulkDelete}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
            <Separator />
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              <X className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* Closing the theater only HIDES it — the engine keeps running (P0-1). */}
      <LiveRunTheater
        open={theaterOpen}
        onOpenChange={setTheaterOpen}
        run={run}
        cases={cases}
        targetUrl={project.targetUrl}
        onOpenRelay={(cid) => {
          setTheaterOpen(false)
          openDetail(cid)
        }}
        onRespond={respond}
        onAbort={abortRun}
      />

      <CaseDetailSheet
        testCase={selectedCase}
        open={openId !== null}
        onOpenChange={(v) => !v && closeDetail()}
        onResolve={handleResolve}
      />

      <CaseEditorDialog
        open={editor.open}
        onOpenChange={(v) => {
          if (!v) setEditor((e) => ({ open: false, mode: e.mode, editing: e.editing }))
        }}
        mode={editor.mode}
        initial={editor.editing}
        onSubmit={handleEditorSubmit}
      />

      {/* Re-run confirm (P1-2) */}
      <Dialog open={confirmRerun} onOpenChange={setConfirmRerun}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Re-run all AI agents?</DialogTitle>
            <DialogDescription>
              This clears current verdicts and evidence for every AI case and dispatches a fresh run.
              Prior screenshots stay visible until each new verdict lands.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmRerun(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setConfirmRerun(false)
                rerunAgents()
              }}
            >
              <RotateCcw className="h-4 w-4" />
              Re-run {aiCases.length} {aiCases.length === 1 ? 'case' : 'cases'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── Screen-reader announcer (P0-7) ───────────────────────────────────────────
// Visually hidden polite live region. Derives per-case transition announcements
// and the run-end summary from run/cases changes during render (no set-state in
// an effect, no refs read during render): the last-announced snapshot is held in
// state and adjusted-during-render per the React "store previous value" pattern.
function statusWord(c: TestCase, awaiting: unknown): string {
  // A case paused for a human reads as an escalation even while 'running'.
  if (c.status === 'running' && awaiting) return 'Needs human — escalated for a verdict'
  switch (c.status) {
    case 'queued': return 'Queued'
    case 'running': return 'Running'
    case 'pass': return 'Passed'
    case 'fail': return 'Failed'
    case 'needs_human': return 'Needs human'
    case 'manual': return 'Manual'
  }
}

interface AnnouncerSnapshot {
  // Last-announced key per case ('awaiting' is a synthetic key for the HITL pause
  // that rides on top of the 'running' status).
  keys: Record<string, string>
  finished: boolean
}

function BoardAnnouncer({ cases, run }: { cases: TestCase[]; run: RunLive }) {
  const [message, setMessage] = useState('')
  const [prev, setPrev] = useState<AnnouncerSnapshot>({ keys: {}, finished: run.finished })

  // Compute the current snapshot purely from props (no refs).
  const curKeys: Record<string, string> = {}
  for (const c of cases) {
    const awaiting = (run.cases[c.id] as { awaiting?: unknown } | undefined)?.awaiting
    curKeys[c.id] = c.status === 'running' && awaiting ? 'awaiting' : c.status
  }

  // Detect transitions vs. the last-announced snapshot.
  const lines: string[] = []
  for (const c of cases) {
    const before = prev.keys[c.id]
    if (before !== undefined && before !== curKeys[c.id]) {
      const awaiting = (run.cases[c.id] as { awaiting?: unknown } | undefined)?.awaiting
      lines.push(`${c.id} ${statusWord(c, awaiting)}.`)
    }
  }
  if (run.finished && !prev.finished) {
    const counts = { pass: 0, fail: 0, needs_human: 0 }
    for (const cid of run.order) {
      const s = cases.find((c) => c.id === cid)?.status
      if (s === 'pass') counts.pass += 1
      else if (s === 'fail') counts.fail += 1
      else if (s === 'needs_human') counts.needs_human += 1
    }
    lines.push(
      `Run complete. ${counts.pass} passed, ${counts.fail} failed, ${counts.needs_human} need a human.`,
    )
  }

  // Adjust-during-render: when the snapshot moved, commit the new snapshot and the
  // announcement in the same render so the live region updates without an effect.
  const snapshotChanged =
    prev.finished !== run.finished ||
    cases.length !== Object.keys(prev.keys).length ||
    cases.some((c) => prev.keys[c.id] !== curKeys[c.id])
  if (snapshotChanged) {
    setPrev({ keys: curKeys, finished: run.finished })
    if (lines.length > 0) setMessage(lines.join(' '))
  }

  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  )
}

// Light visual divider used inside the bulk bar.
function Separator() {
  return <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />
}

// Shared props for a board row, in either table or card form.
interface RowProps {
  testCase: TestCase
  selected: boolean
  onToggleSelect: () => void
  onOpen: () => void
  onReassign: (a: Assignee) => void
  onEdit: () => void
  onDelete: () => void
  onRerun: () => void
  canRerun: boolean
}

function CaseRow({
  testCase: c,
  selected,
  onToggleSelect,
  onOpen,
  onReassign,
  onEdit,
  onDelete,
  onRerun,
  canRerun,
}: RowProps) {
  const reduce = useReducedMotion()
  const needsHuman = c.status === 'needs_human'
  const running = c.status === 'running'

  return (
    <motion.tr
      layout={reduce ? false : 'position'}
      transition={spring}
      className={cn(
        'relative border-b border-border last:border-0 transition-colors',
        'hover:bg-accent/50',
        selected && 'bg-primary/[0.06]',
        needsHuman &&
          'bg-warning/5 shadow-[inset_3px_0_0_0_var(--color-warning),0_0_18px_-6px_var(--color-warning)] hover:bg-warning/10',
      )}
    >
      <td className="px-3 py-3 align-middle">
        <input
          type="checkbox"
          aria-label={`Select ${c.id}`}
          checked={selected}
          onChange={onToggleSelect}
          className="h-4 w-4 cursor-pointer rounded border-border accent-primary"
        />
      </td>
      <td className="px-4 py-3 align-middle">
        <StatusPill status={c.status} />
      </td>
      <td className="px-4 py-3 align-middle">
        <div className="flex flex-wrap items-center gap-2">
          {/* The open-detail affordance is a real button on the title cell (P1-15). */}
          <button
            id={`open-${c.id}`}
            type="button"
            onClick={onOpen}
            className="group/title -mx-1 max-w-full rounded-md px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
              <span className="font-medium group-hover/title:underline">{c.title}</span>
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {c.steps.length} steps · {c.priority} priority
            </span>
          </button>
          {needsHuman && (
            <Badge className="gap-1 border-warning/30 bg-warning/15 text-warning">
              <Siren className="h-3 w-3" />
              Needs you
            </Badge>
          )}
          {resolvedHumanOf(c) && (
            <Badge variant="muted" className="gap-1 border-border">
              <UserCheck className="h-3 w-3" />
              Resolved by human
            </Badge>
          )}
        </div>
      </td>
      <td className="px-4 py-3 align-middle">
        <AssigneeCell testCase={c} onReassign={onReassign} />
      </td>
      <td className="px-4 py-3 align-middle">
        <ResultCell testCase={c} />
      </td>
      <td className="px-4 py-3 align-middle">
        <ProofCell testCase={c} onOpen={onOpen} />
      </td>
      <td className="px-2 py-3 align-middle text-right">
        <RowActions
          testCase={c}
          running={running}
          onEdit={onEdit}
          onDelete={onDelete}
          onRerun={onRerun}
          canRerun={canRerun}
        />
      </td>
    </motion.tr>
  )
}

function CaseCard({
  testCase: c,
  selected,
  onToggleSelect,
  onOpen,
  onReassign,
  onEdit,
  onDelete,
  onRerun,
  canRerun,
}: RowProps) {
  const needsHuman = c.status === 'needs_human'
  const running = c.status === 'running'
  return (
    <li
      className={cn(
        'flex flex-col gap-3 p-4 transition-colors',
        selected && 'bg-primary/[0.06]',
        needsHuman && 'bg-warning/5 shadow-[inset_3px_0_0_0_var(--color-warning)]',
      )}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          aria-label={`Select ${c.id}`}
          checked={selected}
          onChange={onToggleSelect}
          className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-border accent-primary"
        />
        <div className="min-w-0 flex-1">
          <button
            id={`open-${c.id}`}
            type="button"
            onClick={onOpen}
            className="block w-full rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
              <span className="font-medium">{c.title}</span>
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {c.steps.length} steps · {c.priority} priority
            </span>
          </button>
        </div>
        <RowActions
          testCase={c}
          running={running}
          onEdit={onEdit}
          onDelete={onDelete}
          onRerun={onRerun}
          canRerun={canRerun}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <StatusPill status={c.status} />
        {needsHuman && (
          <Badge className="gap-1 border-warning/30 bg-warning/15 text-warning">
            <Siren className="h-3 w-3" />
            Needs you
          </Badge>
        )}
        {resolvedHumanOf(c) && (
          <Badge variant="muted" className="gap-1 border-border">
            <UserCheck className="h-3 w-3" />
            Resolved by human
          </Badge>
        )}
        <AssigneeCell testCase={c} onReassign={onReassign} />
        <ResultCell testCase={c} />
        <ProofCell testCase={c} onOpen={onOpen} />
      </div>
    </li>
  )
}

// Assignee chip + reassign menu, with human-resolved provenance (P0-2).
function AssigneeCell({ testCase: c, onReassign }: { testCase: TestCase; onReassign: (a: Assignee) => void }) {
  const resolvedHuman = resolvedHumanOf(c)
  return (
    <div className="flex flex-col items-start gap-0.5">
      <ReassignMenu assignee={c.assignee} onReassign={onReassign} />
      {resolvedHuman && (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <UserCheck className="h-3 w-3" />
          Resolved by {resolvedHuman}
        </span>
      )}
    </div>
  )
}

// Result cell — never a bare green Pass without evidence (P1-9), and shows
// human-resolved provenance preserving the agent's prior confidence (P0-2).
function ResultCell({ testCase: c }: { testCase: TestCase }) {
  const terminal = isTerminal(c.status)
  const resolvedHuman = resolvedHumanOf(c)

  if (!terminal) return <span className="text-xs text-muted-foreground">—</span>

  if (isUnverifiedPass(c)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-1.5 py-0.5 text-xs text-muted-foreground">
        Pass (no evidence)
      </span>
    )
  }

  return (
    <div className="flex flex-col items-start gap-0.5">
      <div className="flex items-center gap-2">
        <VerdictDot status={c.status} />
        <ConfidenceTag value={c.confidence} />
      </div>
      {resolvedHuman ? (
        <span className="text-[11px] text-muted-foreground">
          Human-resolved{c.confidence !== undefined ? ` · agent was ${Math.round(c.confidence * 100)}%` : ''}
        </span>
      ) : null}
    </div>
  )
}

function ProofCell({ testCase: c, onOpen }: { testCase: TestCase; onOpen: () => void }) {
  const terminal = isTerminal(c.status)
  return <EvidenceThumb src={terminal ? c.screenshot : undefined} alt={`Open evidence for ${c.id}`} onClick={onOpen} />
}

function RowActions({
  testCase: c,
  running,
  onEdit,
  onDelete,
  onRerun,
  canRerun,
}: {
  testCase: TestCase
  running: boolean
  onEdit: () => void
  onDelete: () => void
  onRerun: () => void
  canRerun: boolean
}) {
  const isAi = c.assignee.type === 'ai'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${c.id}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-foreground"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </DropdownMenuItem>
        {isAi && (
          <DropdownMenuItem
            onSelect={onRerun}
            disabled={running || !canRerun}
            className={cn((running || !canRerun) && 'text-muted-foreground')}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-run this case
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {running ? (
          <DropdownMenuItem
            disabled
            onSelect={(e) => e.preventDefault()}
            className="text-muted-foreground"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
            <span className="ml-auto text-[10px] uppercase tracking-wide">Running</span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function VerdictDot({ status }: { status: TestCase['status'] }) {
  const label = status === 'pass' ? 'Pass' : status === 'fail' ? 'Fail' : 'Relay'
  const tone =
    status === 'pass' ? 'text-success' : status === 'fail' ? 'text-destructive' : 'text-warning'
  return <span className={cn('text-xs font-medium', tone)}>{label}</span>
}

function ReassignMenu({ assignee, onReassign }: { assignee: Assignee; onReassign: (a: Assignee) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-6 items-center gap-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <AssigneeChip assignee={assignee} interactive />
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>AI agents</DropdownMenuLabel>
        {AI_AGENTS.map((name) => (
          <DropdownMenuItem key={name} onSelect={() => onReassign({ type: 'ai', name })}>
            <Bot className="h-3.5 w-3.5" />
            {name}
            {assignee.type === 'ai' && assignee.name === name && <Badge variant="muted" className="ml-auto">Current</Badge>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Humans</DropdownMenuLabel>
        {HUMANS.map((name) => (
          <DropdownMenuItem key={name} onSelect={() => onReassign({ type: 'human', name })}>
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-foreground/15 text-[8px] font-semibold">
              {name.split(' ').map((p) => p[0]).join('')}
            </span>
            {name}
            {assignee.type === 'human' && assignee.name === name && <Badge variant="muted" className="ml-auto">Current</Badge>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
