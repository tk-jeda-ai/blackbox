import { useState } from 'react'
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
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
import { useStore } from '@/lib/store'
import { useRunEngine } from '@/hooks/useRunEngine'
import { spring } from '@/lib/motion'
import type { Assignee, TestCase } from '@/mock/data'
import { cn } from '@/lib/utils'

const AI_AGENTS = ['Agent Atlas', 'Agent Beacon']
const HUMANS = ['Priya N.', 'Sam K.']

const isTerminal = (s: TestCase['status']) => s === 'pass' || s === 'fail' || s === 'needs_human'

export function Board() {
  const { id = '' } = useParams()
  const { getProject, getCases, reassign, updateCase, addAudit } = useStore()
  const project = getProject(id)
  const cases = getCases(id)
  const { run, start, reset, isRunning } = useRunEngine(id, project?.targetUrl ?? '')

  const [openId, setOpenId] = useState<string | null>(null)
  const [theaterOpen, setTheaterOpen] = useState(false)
  const selected = cases.find((c) => c.id === openId) ?? null

  if (!project) return <div className="px-6 py-10 text-sm text-muted-foreground">Project not found.</div>

  const aiCases = cases.filter((c) => c.assignee.type === 'ai')
  const queuedAi = aiCases.filter((c) => c.status === 'queued').length
  const summary = project.name

  const hasRun = run.order.length > 0
  const allAiTerminal = aiCases.length > 0 && aiCases.every((c) => isTerminal(c.status))
  // Re-run is offered once there's nothing left queued and the previous run wound down.
  const canRerun = !isRunning && queuedAi === 0 && (run.finished || allAiTerminal) && aiCases.length > 0

  function runAgents() {
    start()
    setTheaterOpen(true)
    toast('AI agents dispatched', { description: `${queuedAi} cases queued for execution.` })
  }

  function rerunAgents() {
    for (const c of aiCases) {
      updateCase(id, c.id, { status: 'queued', confidence: undefined, reasons: [] })
    }
    reset()
    // Let the store/run-engine see the requeued cases before we sequence again.
    requestAnimationFrame(() => {
      start()
      setTheaterOpen(true)
      toast('Re-running AI agents', { description: `${aiCases.length} cases requeued.` })
    })
  }

  function handleResolve(caseId: string, verdict: 'pass' | 'fail', note: string) {
    const c = cases.find((x) => x.id === caseId)
    const reasons = [
      `Resolved by a human as ${verdict === 'pass' ? 'pass' : 'fail'}`,
      ...(note ? [`Note: ${note}`] : []),
      ...(c?.reasons ?? []),
    ]
    updateCase(id, caseId, { status: verdict, confidence: 1, reasons })
    addAudit(id, { kind: 'resolved', caseId, text: `${caseId} resolved by a human as ${verdict}${note ? ` — “${note}”` : ''}` })
    toast.success(`${caseId} resolved as ${verdict}`)
    setOpenId(null)
  }

  const primaryDisabled = isRunning || queuedAi === 0

  return (
    <div className="px-6 py-6">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">{summary}</h1>
          <a
            className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background rounded-sm"
            href={project.targetUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {project.targetUrl}
          </a>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Testing the checkout, cart, promo, and search flows discovered on the sample store.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(isRunning || hasRun) && (
            <Button variant="outline" onClick={() => setTheaterOpen(true)}>
              <Radio className={cn('h-4 w-4', isRunning && 'text-agent')} />
              Watch live
            </Button>
          )}
          {canRerun ? (
            <Button variant="secondary" onClick={rerunAgents}>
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

      <StatusCounters cases={cases} className="mb-4" />

      {cases.length === 0 ? (
        <EmptyState
          icon={LayoutGrid}
          title="No test cases yet"
          description="Run discovery and generate a test plan to populate the board."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="w-[140px] px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Test case</th>
                <th className="w-[180px] px-4 py-2.5 font-medium">Assignee</th>
                <th className="w-[150px] px-4 py-2.5 font-medium">Result</th>
                <th className="w-[80px] px-4 py-2.5 font-medium">Proof</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <CaseRow
                  key={c.id}
                  testCase={c}
                  onOpen={() => setOpenId(c.id)}
                  onReassign={(a) => reassign(id, c.id, a)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <LiveRunTheater
        open={theaterOpen}
        onOpenChange={setTheaterOpen}
        run={run}
        cases={cases}
        targetUrl={project.targetUrl}
        onOpenRelay={(cid) => {
          setTheaterOpen(false)
          setOpenId(cid)
        }}
      />

      <CaseDetailSheet
        testCase={selected}
        open={openId !== null}
        onOpenChange={(v) => !v && setOpenId(null)}
        onResolve={handleResolve}
      />
    </div>
  )
}

function CaseRow({
  testCase: c,
  onOpen,
  onReassign,
}: {
  testCase: TestCase
  onOpen: () => void
  onReassign: (a: Assignee) => void
}) {
  const reduce = useReducedMotion()
  const terminal = isTerminal(c.status)
  const needsHuman = c.status === 'needs_human'

  return (
    <motion.tr
      layout={reduce ? false : 'position'}
      transition={spring}
      role="button"
      tabIndex={0}
      aria-label={`Open ${c.id}: ${c.title}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      className={cn(
        'relative cursor-pointer border-b border-border last:border-0 outline-none transition-colors',
        'hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        needsHuman &&
          'bg-warning/5 shadow-[inset_3px_0_0_0_var(--color-warning),0_0_18px_-6px_var(--color-warning)] hover:bg-warning/10',
      )}
    >
      <td className="px-4 py-3 align-middle">
        <StatusPill status={c.status} />
      </td>
      <td className="px-4 py-3 align-middle">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">{c.id}</span>
          <span className="font-medium">{c.title}</span>
          {needsHuman && (
            <Badge className="gap-1 border-warning/30 bg-warning/15 text-warning">
              <Siren className="h-3 w-3" />
              Needs you
            </Badge>
          )}
        </div>
        <span className="text-xs text-muted-foreground">
          {c.steps.length} steps · {c.priority} priority
        </span>
      </td>
      <td className="px-4 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
        <ReassignMenu assignee={c.assignee} onReassign={onReassign} />
      </td>
      <td className="px-4 py-3 align-middle">
        {terminal ? (
          <div className="flex items-center gap-2">
            <VerdictDot status={c.status} />
            <ConfidenceTag value={c.confidence} />
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-4 py-3 align-middle">
        <EvidenceThumb src={terminal ? c.screenshot : undefined} onClick={onOpen} />
      </td>
    </motion.tr>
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
          className="inline-flex items-center gap-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <AssigneeChip assignee={assignee} interactive />
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>AI agents</DropdownMenuLabel>
        {AI_AGENTS.map((name) => (
          <DropdownMenuItem key={name} onClick={() => onReassign({ type: 'ai', name })}>
            <Bot className="h-3.5 w-3.5" />
            {name}
            {assignee.type === 'ai' && assignee.name === name && <Badge variant="muted" className="ml-auto">Current</Badge>}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Humans</DropdownMenuLabel>
        {HUMANS.map((name) => (
          <DropdownMenuItem key={name} onClick={() => onReassign({ type: 'human', name })}>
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
