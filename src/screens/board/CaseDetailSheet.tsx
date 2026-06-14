import { useId, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import {
  ListChecks,
  CheckSquare,
  Activity,
  Image as ImageIcon,
  Gavel,
  MousePointerClick,
  Keyboard,
  Navigation,
  CircleCheck,
  Camera,
  Siren,
  ThumbsUp,
  ThumbsDown,
  ArrowRight,
  ShieldQuestion,
  Sparkles,
  UserCheck,
  ClipboardCheck,
} from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { StatusPill } from '@/components/shared/StatusPill'
import { AssigneeChip } from '@/components/shared/AssigneeChip'
import { ConfidenceTag } from '@/components/shared/ConfidenceTag'
import type { AgentAction, AgentActionKind, TestCase } from '@/mock/data'
import { escalationMeta, priorityMeta } from '@/lib/status'
import { dur, ease, listContainer, listItem, spring } from '@/lib/motion'
import { cn } from '@/lib/utils'

const actionIcon: Record<AgentActionKind, typeof Navigation> = {
  navigate: Navigation,
  click: MousePointerClick,
  type: Keyboard,
  assert: CircleCheck,
  screenshot: Camera,
  escalate: Siren,
}

const TAB_VALUES = ['steps', 'criteria', 'log', 'evidence'] as const
type TabValue = (typeof TAB_VALUES)[number]

const isTerminal = (s: TestCase['status']) => s === 'pass' || s === 'fail' || s === 'needs_human'

/** Confidence at/above which the agent calls a verdict itself; below it escalates. */
const ESCALATION_THRESHOLD = 0.8

/**
 * Provenance: who landed the current verdict. The data lane may attach an explicit
 * `resolvedBy` to a case; until then we infer human resolution from the audit-style
 * reason strings written by the resolve/respond paths ("Resolved by a human …").
 * Read defensively so this compiles whether or not the field has shipped.
 */
const RESOLVED_BY_HUMAN_RE = /resolved (live )?by a human/i
function resolvedByHuman(c: TestCase): boolean {
  const explicit = (c as { resolvedBy?: 'human' | 'ai' }).resolvedBy
  if (explicit) return explicit === 'human'
  return (c.reasons ?? []).some((r) => RESOLVED_BY_HUMAN_RE.test(r))
}

/** A human owns this case and it still needs a recorded verdict. */
const isHumanResolvable = (c: TestCase) =>
  c.assignee.type === 'human' && (c.status === 'manual' || c.status === 'queued')

/** Confidence → text tone, matching ConfidenceTag's thresholds. */
function confidenceTone(value: number): string {
  if (value >= ESCALATION_THRESHOLD) return 'text-success'
  if (value >= 0.6) return 'text-warning'
  return 'text-destructive'
}

/**
 * After a human resolves, the live case's `confidence` is overwritten to 1 (human
 * certainty), so the agent's original number is recovered from the recorded reason
 * line ("… confidence 0.42") when present. Returns undefined if it can't be found —
 * in which case we suppress a misleading 100% rather than invent one.
 */
function originalAgentConfidence(c: TestCase): number | undefined {
  if (c.confidence !== undefined && c.confidence < 1) return c.confidence
  for (const r of c.reasons ?? []) {
    const m = r.match(/confidence\s+(0?\.\d+|\d+%)/i)
    if (m) {
      const raw = m[1]
      const n = raw.endsWith('%') ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw)
      if (Number.isFinite(n) && n < 1) return n
    }
  }
  return undefined
}

/** Heuristic: which acceptance criterion is the subjective, judgment-call one. */
const SUBJECTIVE_RE = /\b(brand|on-brand|clear|friendly|consistent|voice|tone|intuitive|delight|polish|feel|natural|trustworthy)\b/i
function subjectiveCriterionIndex(acceptance: string[]): number {
  const hit = acceptance.findIndex((a) => SUBJECTIVE_RE.test(a))
  if (hit !== -1) return hit
  return acceptance.length > 1 ? acceptance.length - 1 : -1
}

export function CaseDetailSheet({
  testCase,
  open,
  onOpenChange,
  onResolve,
}: {
  testCase: TestCase | null
  open: boolean
  onOpenChange: (v: boolean) => void
  onResolve: (caseId: string, verdict: 'pass' | 'fail', note: string) => void
}) {
  const reduce = useReducedMotion()
  const [note, setNote] = useState('')
  const [tab, setTab] = useState<TabValue>('steps')
  const [resolved, setResolved] = useState<{ verdict: 'pass' | 'fail'; note: string } | null>(null)

  // Reset per-case interaction state whenever the case identity changes
  // (React's "adjust state during render when a prop changes" pattern).
  const caseId = testCase?.id ?? null
  const [prevCaseId, setPrevCaseId] = useState(caseId)
  if (caseId !== prevCaseId) {
    setPrevCaseId(caseId)
    setNote('')
    setTab('steps')
    setResolved(null)
  }

  if (!testCase) return null
  const c = testCase
  const terminal = isTerminal(c.status)
  const escalated = c.status === 'needs_human'
  // A human owns this and still owes a verdict — surface a compact resolve block.
  const manualResolvable = isHumanResolvable(c)
  // Provenance: a terminal pass/fail that a human landed (vs. an AI verdict).
  const humanResolved = terminal && c.status !== 'needs_human' && resolvedByHuman(c)
  const originalConfidence = humanResolved ? originalAgentConfidence(c) : undefined
  // PASS on an escalated/low-confidence case needs a written rationale; FAIL is frictionless.
  const passNeedsRationale = escalated

  function resolve(verdict: 'pass' | 'fail') {
    const trimmed = note.trim()
    // Pass on a judgment call must carry a rationale — guard at the source too.
    if (verdict === 'pass' && passNeedsRationale && !trimmed) return
    // Show the satisfying collapse → summary first, then commit upstream.
    setResolved({ verdict, note: trimmed })
    const commit = () => onResolve(c.id, verdict, trimmed)
    if (reduce) commit()
    else window.setTimeout(commit, 620)
  }

  const headerDelay = (i: number) => (reduce ? 0 : 0.04 + i * 0.05)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="shrink-0 border-b border-border">
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out, delay: headerDelay(0) }}
            className="flex items-center gap-2 text-xs text-muted-foreground"
          >
            <span className="font-mono">{c.id}</span>
            <span>·</span>
            <span className={priorityMeta[c.priority].className}>{priorityMeta[c.priority].label} priority</span>
          </motion.div>
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out, delay: headerDelay(1) }}
          >
            <SheetTitle className="pr-6 text-base leading-snug">{c.title}</SheetTitle>
          </motion.div>
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: dur.base, ease: ease.out, delay: headerDelay(2) }}
            className="flex flex-wrap items-center gap-2 pt-1"
          >
            <StatusPill status={c.status} />
            {humanResolved ? (
              <ResolvedByHumanChip />
            ) : (
              <AssigneeChip assignee={c.assignee} />
            )}
            {humanResolved ? (
              // Provenance: the verdict was a human's, so don't imply the agent was
              // certain — show the ORIGINAL agent confidence as context, if known.
              originalConfidence !== undefined && (
                <span className="text-xs text-muted-foreground">
                  agent was{' '}
                  <span className={confidenceTone(originalConfidence)}>
                    {Math.round(originalConfidence * 100)}%
                  </span>
                </span>
              )
            ) : (
              terminal && c.confidence !== undefined && <ConfidenceTag value={c.confidence} />
            )}
          </motion.div>
        </SheetHeader>

        {/* Scroll body: the dossier + tabs scroll together under the fixed header. */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Relay handoff — the product's thesis, the money shot */}
          {escalated && (
          <HandoffDossier
            testCase={c}
            note={note}
            setNote={setNote}
            onResolve={resolve}
            resolved={resolved}
            reduce={!!reduce}
          />
        )}

        {/* Manual resolve — any human-owned, non-terminal case (manual / human-queued)
            can record a verdict here, not just escalated relays. */}
        {!escalated && manualResolvable && (
          <ManualResolveBlock
            testCase={c}
            note={note}
            setNote={setNote}
            onResolve={resolve}
            resolved={resolved}
            reduce={!!reduce}
          />
        )}

        <motion.div
          className="p-6"
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: dur.slow, ease: ease.out, delay: headerDelay(3) }}
        >
          <Tabs value={tab} onValueChange={(v) => setTab(v as TabValue)}>
            <TabsList className="relative w-full">
              {TAB_VALUES.map((value) => (
                <TabsTrigger key={value} value={value} className="relative flex-1">
                  {tab === value && !reduce && (
                    <motion.span
                      layoutId="case-tab-active"
                      className="absolute inset-0 rounded-md bg-card shadow-sm"
                      transition={spring}
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {value === 'steps' && <ListChecks className="h-3.5 w-3.5" />}
                    {value === 'criteria' && <CheckSquare className="h-3.5 w-3.5" />}
                    {value === 'log' && <Activity className="h-3.5 w-3.5" />}
                    {value === 'evidence' && <ImageIcon className="h-3.5 w-3.5" />}
                    {value === 'steps' && 'Steps'}
                    {value === 'criteria' && 'Criteria'}
                    {value === 'log' && 'Log'}
                    {value === 'evidence' && 'Proof'}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: dur.fast, ease: ease.out }}
                className="mt-4"
              >
                <TabsContent value="steps" forceMount={tab === 'steps' ? true : undefined} className="mt-0">
                  {tab === 'steps' && (
                    <ol className="space-y-2">
                      {c.steps.map((s, i) => (
                        <li key={i} className="flex gap-3 text-sm">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                            {i + 1}
                          </span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </TabsContent>

                <TabsContent value="criteria" forceMount={tab === 'criteria' ? true : undefined} className="mt-0">
                  {tab === 'criteria' && (
                    <CriteriaList
                      acceptance={c.acceptance}
                      highlightIndex={escalated ? subjectiveCriterionIndex(c.acceptance) : -1}
                    />
                  )}
                </TabsContent>

                <TabsContent value="log" forceMount={tab === 'log' ? true : undefined} className="mt-0">
                  {tab === 'log' &&
                    (c.actions && c.actions.length > 0 ? (
                      <ActionTimeline actions={c.actions} reduce={!!reduce} />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {c.assignee.type === 'human'
                          ? 'Assigned to a human — no agent log.'
                          : 'No agent actions recorded yet.'}
                      </p>
                    ))}
                </TabsContent>

                <TabsContent value="evidence" forceMount={tab === 'evidence' ? true : undefined} className="mt-0">
                  {tab === 'evidence' &&
                    (terminal && c.screenshot ? (
                      <figure className="space-y-2">
                        <img
                          src={c.screenshot}
                          alt="Evidence screenshot"
                          className="w-full rounded-lg border border-border"
                        />
                        <figcaption className="text-xs text-muted-foreground">
                          Captured by {c.assignee.name} during execution.
                        </figcaption>
                      </figure>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No evidence captured yet — run this case to capture a screenshot.
                      </p>
                    ))}
                </TabsContent>
              </motion.div>
            </AnimatePresence>
          </Tabs>

          {/* Verdict */}
          {terminal && c.reasons && c.reasons.length > 0 && (
            <>
              <Separator className="my-5" />
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Gavel className="h-4 w-4 text-muted-foreground" />
                  {escalated ? 'Why the agent escalated' : humanResolved ? 'Human verdict' : 'Verdict'}
                  {humanResolved ? (
                    // Don't render the synthetic 100% — show the agent's original
                    // confidence as context, or nothing if it can't be recovered.
                    originalConfidence !== undefined && (
                      <span className="ml-auto text-xs text-muted-foreground">
                        agent was{' '}
                        <span className={confidenceTone(originalConfidence)}>
                          {Math.round(originalConfidence * 100)}%
                        </span>
                      </span>
                    )
                  ) : (
                    c.confidence !== undefined && <ConfidenceTag value={c.confidence} className="ml-auto" />
                  )}
                </div>
                <ul className="space-y-1.5">
                  {c.reasons.map((r, i) => (
                    <li key={i} className="flex gap-2 text-sm text-muted-foreground">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-muted-foreground/60" />
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </motion.div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

// ── Handoff dossier ──────────────────────────────────────────────────────────

function HandoffDossier({
  testCase,
  note,
  setNote,
  onResolve,
  resolved,
  reduce,
}: {
  testCase: TestCase
  note: string
  setNote: (v: string) => void
  onResolve: (verdict: 'pass' | 'fail') => void
  resolved: { verdict: 'pass' | 'fail'; note: string } | null
  reduce: boolean
}) {
  const noteId = useId()
  const agent = testCase.assignee.name
  const reasonLabel = testCase.escalationReason
    ? escalationMeta[testCase.escalationReason].label
    : 'Low confidence'
  const confidence = testCase.confidence ?? 0.42
  const subjIdx = subjectiveCriterionIndex(testCase.acceptance)
  const subjectiveCriterion = subjIdx !== -1 ? testCase.acceptance[subjIdx] : undefined
  // Passing a judgment call requires a written rationale (fail does not).
  const passDisabled = note.trim().length === 0

  return (
    <section
      aria-label="Handoff dossier"
      className="overflow-hidden border-b border-warning/30 bg-warning/[0.07]"
    >
      <AnimatePresence mode="wait" initial={false}>
        {resolved ? (
          <motion.div
            key="resolved"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: dur.slow, ease: ease.out }}
          >
            <ResolvedSummary verdict={resolved.verdict} note={resolved.note} reduce={reduce} />
          </motion.div>
        ) : (
          <motion.div
            key="dossier"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: dur.slow, ease: ease.out }}
          >
            <motion.div
              variants={reduce ? undefined : listContainer}
              initial={reduce ? false : 'hidden'}
              animate="show"
              className="space-y-4 p-6"
            >
              {/* Header — the agent is asking for a call */}
              <motion.div variants={reduce ? undefined : listItem} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-warning/40 bg-warning/15 text-warning">
                  <ShieldQuestion className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{agent} needs your call</h3>
                    <Badge variant="muted" className="ml-auto shrink-0 border border-warning/30 bg-warning/15 text-warning">
                      {reasonLabel}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Escalated for a human verdict — the agent declined to guess.
                  </p>
                </div>
              </motion.div>

              {/* Confidence gauge — the 0.42 felt, not just read */}
              <motion.div variants={reduce ? undefined : listItem}>
                <ConfidenceGauge value={confidence} reduce={reduce} />
              </motion.div>

              {/* Agent restraint — quietly confident */}
              <motion.div
                variants={reduce ? undefined : listItem}
                className="flex gap-2.5 rounded-lg border border-border bg-card/70 p-3"
              >
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-agent" />
                <p className="text-sm leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground">{agent}</span> completed every step but stopped
                  short of a verdict — correctness here is a brand judgment, so it relayed the call to you.
                </p>
              </motion.div>

              {/* The subjective criterion that blocked an automated verdict */}
              {subjectiveCriterion && (
                <motion.div variants={reduce ? undefined : listItem}>
                  <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    The judgment call
                  </p>
                  <div className="flex gap-2.5 rounded-lg border border-warning/40 bg-warning/10 p-3">
                    <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <p className="text-sm leading-relaxed text-foreground">
                      <span className="underline decoration-warning/60 decoration-2 underline-offset-2">
                        {subjectiveCriterion}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Subjective — only a person can score this.
                      </span>
                    </p>
                  </div>
                </motion.div>
              )}

              {/* Handoff brief */}
              {testCase.humanBrief && (
                <motion.div
                  variants={reduce ? undefined : listItem}
                  className="rounded-lg border border-border bg-card/70 p-3"
                >
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Handoff brief
                  </p>
                  <p className="text-sm leading-relaxed">{testCase.humanBrief}</p>
                </motion.div>
              )}

              {/* Resolution note — REQUIRED to pass a judgment call (fail may stay
                  frictionless). The agent declined to guess; a pass must say why. */}
              <motion.div variants={reduce ? undefined : listItem} className="space-y-1.5">
                <label htmlFor={noteId} className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Resolution note
                  <span className="text-warning">required to pass</span>
                </label>
                <Textarea
                  id={noteId}
                  aria-label="Resolution note"
                  aria-required={passDisabled || undefined}
                  placeholder="Why does this pass? A rationale is required to pass a judgment call."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="bg-card/70"
                />
              </motion.div>

              {/* Split verdict */}
              <motion.div variants={reduce ? undefined : listItem} className="grid grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  disabled={passDisabled}
                  aria-disabled={passDisabled}
                  title={passDisabled ? 'Add a rationale to pass this judgment call' : undefined}
                  whileTap={reduce || passDisabled ? undefined : { scale: 0.97 }}
                  onClick={() => onResolve('pass')}
                  className="flex h-11 items-center justify-center gap-2 rounded-lg bg-success text-sm font-semibold text-white shadow-sm transition-colors hover:bg-success/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-success"
                >
                  <ThumbsUp className="h-4 w-4" />
                  Resolve as pass
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={reduce ? undefined : { scale: 0.97 }}
                  onClick={() => onResolve('fail')}
                  className="flex h-11 items-center justify-center gap-2 rounded-lg bg-destructive text-sm font-semibold text-destructive-foreground shadow-sm transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <ThumbsDown className="h-4 w-4" />
                  Resolve as fail
                </motion.button>
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

// ── Resolved-by-human provenance chip ────────────────────────────────────────

function ResolvedByHumanChip() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
      <UserCheck className="h-3.5 w-3.5" />
      Resolved by human
    </span>
  )
}

// ── Manual resolve (non-escalated, human-owned cases) ────────────────────────
// A compact verdict control for any human-owned, non-terminal case (manual or a
// human-owned queued case). Reuses onResolve (and the same collapse → summary
// beat) so the audit trail is identical to a relay resolution.

function ManualResolveBlock({
  testCase,
  note,
  setNote,
  onResolve,
  resolved,
  reduce,
}: {
  testCase: TestCase
  note: string
  setNote: (v: string) => void
  onResolve: (verdict: 'pass' | 'fail') => void
  resolved: { verdict: 'pass' | 'fail'; note: string } | null
  reduce: boolean
}) {
  const noteId = useId()
  return (
    <section
      aria-label="Record result"
      className="overflow-hidden border-b border-border bg-muted/30"
    >
      <AnimatePresence mode="wait" initial={false}>
        {resolved ? (
          <motion.div
            key="resolved"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: dur.slow, ease: ease.out }}
          >
            <ResolvedSummary verdict={resolved.verdict} note={resolved.note} reduce={reduce} />
          </motion.div>
        ) : (
          <motion.div
            key="form"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: dur.slow, ease: ease.out }}
            className="space-y-3 p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground">
                <ClipboardCheck className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-foreground">Record your result</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Assigned to {testCase.assignee.name} — log a pass or fail to close it out.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={noteId} className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Note <span className="font-normal normal-case text-muted-foreground/70">(optional)</span>
              </label>
              <Textarea
                id={noteId}
                aria-label="Result note"
                placeholder="What did you observe? (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="bg-card/70"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <motion.button
                type="button"
                whileTap={reduce ? undefined : { scale: 0.97 }}
                onClick={() => onResolve('pass')}
                className="flex h-11 items-center justify-center gap-2 rounded-lg bg-success text-sm font-semibold text-white shadow-sm transition-colors hover:bg-success/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <ThumbsUp className="h-4 w-4" />
                Mark pass
              </motion.button>
              <motion.button
                type="button"
                whileTap={reduce ? undefined : { scale: 0.97 }}
                onClick={() => onResolve('fail')}
                className="flex h-11 items-center justify-center gap-2 rounded-lg bg-destructive text-sm font-semibold text-destructive-foreground shadow-sm transition-colors hover:bg-destructive/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <ThumbsDown className="h-4 w-4" />
                Mark fail
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

function ResolvedSummary({
  verdict,
  note,
  reduce,
}: {
  verdict: 'pass' | 'fail'
  note: string
  reduce: boolean
}) {
  const isPass = verdict === 'pass'
  const Icon = isPass ? ThumbsUp : ThumbsDown
  return (
    <div
      className={cn(
        'flex items-start gap-3 p-6',
        isPass ? 'bg-success/10' : 'bg-destructive/10',
      )}
    >
      <motion.span
        initial={reduce ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={spring}
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
          isPass ? 'bg-success text-white' : 'bg-destructive text-destructive-foreground',
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
      </motion.span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-sm font-semibold text-foreground">
          You resolved this as{' '}
          <span className={isPass ? 'text-success' : 'text-destructive'}>
            {isPass ? 'pass' : 'fail'}
          </span>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">Recorded to the audit trail.</p>
        {note && (
          <p className="mt-2 border-l-2 border-border pl-2.5 text-sm italic leading-relaxed text-muted-foreground">
            “{note}”
          </p>
        )}
      </div>
    </div>
  )
}

// ── Confidence gauge ─────────────────────────────────────────────────────────

function ConfidenceGauge({ value, reduce }: { value: number; reduce: boolean }) {
  const pct = Math.round(value * 100)
  const barPct = Math.round(ESCALATION_THRESHOLD * 100)
  const tone =
    value >= ESCALATION_THRESHOLD
      ? { text: 'text-success', stroke: 'stroke-success' }
      : value >= 0.6
        ? { text: 'text-warning', stroke: 'stroke-warning' }
        : { text: 'text-destructive', stroke: 'stroke-destructive' }

  // Half-circle arc gauge (180°). Radius 40, semicircle length = π·r.
  const r = 40
  const arc = Math.PI * r
  const offset = arc * (1 - value)

  return (
    <div className="flex items-center gap-4 rounded-lg border border-border bg-card/70 p-3">
      <div className="relative h-[58px] w-[92px] shrink-0">
        <svg viewBox="0 0 100 54" className="h-full w-full overflow-visible">
          <path
            d="M 10 50 A 40 40 0 0 1 90 50"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            className="stroke-muted"
          />
          <motion.path
            d="M 10 50 A 40 40 0 0 1 90 50"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            className={tone.stroke}
            strokeDasharray={arc}
            initial={reduce ? { strokeDashoffset: offset } : { strokeDashoffset: arc }}
            animate={{ strokeDashoffset: offset }}
            transition={reduce ? { duration: 0 } : { duration: dur.reveal, ease: ease.out, delay: 0.1 }}
          />
        </svg>
        <div className="absolute inset-0 flex items-end justify-center pb-0.5">
          <span className={cn('text-lg font-semibold tabular-nums', tone.text)}>{pct}%</span>
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">Agent confidence</p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          Below the {barPct}% bar to call it automatically — so it asked instead of guessing.
        </p>
      </div>
    </div>
  )
}

// ── Criteria list ────────────────────────────────────────────────────────────

function CriteriaList({
  acceptance,
  highlightIndex,
}: {
  acceptance: string[]
  highlightIndex: number
}) {
  return (
    <ul className="space-y-2">
      {acceptance.map((a, i) => {
        const flagged = i === highlightIndex
        return (
          <li
            key={i}
            className={cn(
              'flex gap-2.5 rounded-md text-sm',
              flagged && 'border border-warning/40 bg-warning/10 p-2.5',
            )}
          >
            <CheckSquare
              className={cn('mt-0.5 h-4 w-4 shrink-0', flagged ? 'text-warning' : 'text-muted-foreground')}
            />
            <span className={flagged ? 'text-foreground' : undefined}>
              {a}
              {flagged && (
                <span className="ml-2 align-middle text-xs font-medium text-warning">judgment call</span>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// ── Agent action timeline ────────────────────────────────────────────────────

function ActionTimeline({
  actions,
  reduce,
}: {
  actions: AgentAction[]
  reduce: boolean
}) {
  return (
    <motion.ol
      className="relative pl-1"
      variants={reduce ? undefined : listContainer}
      initial={reduce ? false : 'hidden'}
      animate="show"
    >
      {actions.map((a, i) => {
        const Icon = actionIcon[a.kind]
        const isEscalate = a.kind === 'escalate'
        const isLast = i === actions.length - 1
        return (
          <motion.li
            key={i}
            variants={reduce ? undefined : listItem}
            className="relative flex items-start gap-3 pb-4 last:pb-0"
          >
            {/* vertical connector */}
            {!isLast && (
              <span
                aria-hidden
                className={cn(
                  'absolute left-3 top-6 h-[calc(100%-1.5rem)] w-px -translate-x-1/2',
                  isEscalate ? 'bg-warning/40' : 'bg-border',
                )}
              />
            )}
            <span
              className={cn(
                'relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                isEscalate
                  ? 'border-warning/50 bg-warning/15 text-warning'
                  : 'border-border bg-muted text-muted-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="flex-1 pt-0.5">
              <p className={cn('text-sm', isEscalate && 'font-medium text-warning')}>
                <span className="capitalize">{a.kind}</span>
                <span className="text-muted-foreground"> · {a.detail}</span>
              </p>
              {isEscalate && (
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-warning">
                  <ArrowRight className="h-3 w-3" />
                  relayed to a human
                </p>
              )}
            </div>
            <span className="pt-0.5 font-mono text-xs text-muted-foreground">{a.at}s</span>
          </motion.li>
        )
      })}
    </motion.ol>
  )
}
