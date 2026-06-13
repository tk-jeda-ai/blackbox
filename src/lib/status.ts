import type { CaseStatus, Priority, EscalationReason } from '@/mock/data'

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
