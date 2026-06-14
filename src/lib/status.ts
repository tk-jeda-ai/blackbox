import type { CaseStatus, Priority, EscalationReason, TestCase } from '@/mock/data'

interface StatusMeta {
  label: string
  /** tailwind classes for the pill background + text */
  className: string
  /** dot color class */
  dot: string
}

export const statusMeta: Record<CaseStatus, StatusMeta> = {
  queued: { label: 'Queued', className: 'bg-muted text-muted-foreground', dot: 'bg-muted-foreground/60' },
  running: { label: 'Running', className: 'bg-info/15 text-info ring-1 ring-inset ring-info/25', dot: 'bg-info' },
  pass: { label: 'Passed', className: 'bg-success/15 text-success', dot: 'bg-success' },
  fail: { label: 'Failed', className: 'bg-destructive/15 text-destructive', dot: 'bg-destructive' },
  needs_human: { label: 'Needs human', className: 'bg-warning/20 text-warning ring-1 ring-inset ring-warning/30', dot: 'bg-warning' },
  manual: { label: 'Manual', className: 'bg-secondary text-secondary-foreground', dot: 'bg-muted-foreground/60' },
}

export const priorityMeta: Record<Priority, { label: string; className: string }> = {
  high: { label: 'High', className: 'text-destructive' },
  medium: { label: 'Medium', className: 'text-warning' },
  low: { label: 'Low', className: 'text-muted-foreground' },
}

export const escalationMeta: Record<EscalationReason, { label: string }> = {
  low_confidence: { label: 'Low confidence' },
  blocked: { label: 'Blocked' },
  judgment_call: { label: 'Judgment call' },
}

/** Order used for status counters across the app. */
export const counterOrder: CaseStatus[] = ['pass', 'fail', 'needs_human', 'running', 'queued', 'manual']

export function countByStatus(statuses: CaseStatus[]): Record<CaseStatus, number> {
  const base: Record<CaseStatus, number> = {
    queued: 0, running: 0, pass: 0, fail: 0, needs_human: 0, manual: 0,
  }
  for (const s of statuses) base[s] += 1
  return base
}

/**
 * The status a case should be *bucketed* under for the counters, which differs
 * from its raw board status during an in-run pause: a case that is mid-run but
 * awaiting a human decision is surfaced as "Needs human" so the counter agrees
 * with the per-row "Needs you" badge (P2-12). `awaitingIds` is the set of case
 * ids the run engine has paused on (status === 'running' with `awaiting`).
 */
export function bucketStatus(c: TestCase, awaitingIds?: ReadonlySet<string>): CaseStatus {
  if (c.status === 'running' && awaitingIds?.has(c.id)) return 'needs_human'
  return c.status
}

/** Counts cases by their *bucketed* status (paused cases fold into needs_human). */
export function countCases(
  cases: TestCase[],
  awaitingIds?: ReadonlySet<string>,
): Record<CaseStatus, number> {
  return countByStatus(cases.map((c) => bucketStatus(c, awaitingIds)))
}
