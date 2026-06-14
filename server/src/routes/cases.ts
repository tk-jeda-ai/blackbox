// ─────────────────────────────────────────────────────────────────────────────
// /api/cases router — operations on an individual case by id: patch, delete,
// assign (change owner), and resolve (human adjudicates an escalated case). The
// escalation rule is sacred: agents escalate rather than guess, and a human
// resolves here — so /resolve flips status to pass/fail, records a result row,
// and writes a 'resolved' audit event with the human's note.
// ─────────────────────────────────────────────────────────────────────────────

import { Hono } from 'hono'
import { z } from 'zod'
import { registerRoutes } from './registry.ts'
import { handler, notFound, param, parseBody } from './_shared.ts'
import {
  deleteCase,
  getCase,
  patchCase,
  type CasePatch,
} from '../repo/cases.ts'
import { appendAudit } from '../repo/audit.ts'
import {
  createRun,
  latestRun,
  recordResult,
  setRunStatus,
} from '../repo/runs.ts'
import { getProject } from '../repo/projects.ts'
import { broadcast } from '../realtime/hub.ts'
import type { CaseStatus } from '@shared/types.ts'

const router = new Hono()

// ── Schemas ──────────────────────────────────────────────────────────────────

const assigneeSchema = z.object({
  type: z.enum(['ai', 'human']),
  name: z.string().min(1),
})

const patchCaseSchema = z
  .object({
    title: z.string().min(1).optional(),
    steps: z.array(z.string()).optional(),
    acceptance: z.array(z.string()).optional(),
    priority: z.enum(['high', 'medium', 'low']).optional(),
    assignee: assigneeSchema.optional(),
    status: z
      .enum(['queued', 'running', 'pass', 'fail', 'needs_human', 'manual'])
      .optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    reasons: z.array(z.string()).optional(),
    humanBrief: z.string().nullable().optional(),
    escalationReason: z
      .enum(['low_confidence', 'blocked', 'judgment_call'])
      .nullable()
      .optional(),
    screenshot: z.string().nullable().optional(),
    expectedOutcome: z.enum(['pass', 'fail', 'needs_human']).nullable().optional(),
  })
  .strict()

const assignSchema = z.object({ assignee: assigneeSchema })

const resolveSchema = z.object({
  verdict: z.enum(['pass', 'fail']),
  note: z.string().default(''),
})

function requireCase(id: string) {
  const tc = getCase(id)
  if (!tc) notFound('Case')
  return tc!
}

// ── PATCH /cases/:id ─────────────────────────────────────────────────────────

router.patch(
  '/:id',
  handler(async (c) => {
    const existing = requireCase(param(c, 'id'))
    const body = await parseBody(c, patchCaseSchema)
    const updated = patchCase(existing.id, body as CasePatch)
    if (!updated) notFound('Case')
    return c.json(updated)
  }),
)

// ── DELETE /cases/:id ────────────────────────────────────────────────────────

router.delete(
  '/:id',
  handler((c) => {
    const existing = requireCase(param(c, 'id'))
    deleteCase(existing.id)
    appendAudit({
      projectId: existing.projectId,
      kind: 'created',
      caseId: existing.id,
      text: `${existing.id} deleted`,
    })
    return c.json({ ok: true })
  }),
)

// ── POST /cases/:id/assign ───────────────────────────────────────────────────

router.post(
  '/:id/assign',
  handler(async (c) => {
    const existing = requireCase(param(c, 'id'))
    const { assignee } = await parseBody(c, assignSchema)
    // Reassigning resets the case to its natural pending state for the new owner:
    // a human-owned case becomes 'manual', an AI-owned case re-enters the queue.
    const status: CaseStatus = assignee.type === 'human' ? 'manual' : 'queued'
    const updated = patchCase(existing.id, { assignee, status })!
    appendAudit({
      projectId: existing.projectId,
      kind: 'assigned',
      caseId: existing.id,
      text: `${existing.id} assigned to ${assignee.name} (${assignee.type})`,
    })
    return c.json(updated)
  }),
)

// ── POST /cases/:id/resolve (human adjudication of an escalation) ─────────────

router.post(
  '/:id/resolve',
  handler(async (c) => {
    const existing = requireCase(param(c, 'id'))
    const { verdict, note } = await parseBody(c, resolveSchema)

    const status: CaseStatus = verdict === 'pass' ? 'pass' : 'fail'
    const reasons = note ? [`Human resolution: ${note}`] : ['Resolved by human']
    const updated = patchCase(existing.id, {
      status,
      reasons,
      confidence: 1,
      // Clearing the escalation marks the relay as closed.
      escalationReason: null,
    })!

    // Record the human verdict against the project's run (create one if none).
    let run = latestRun(existing.projectId)
    if (!run) {
      const project = getProject(existing.projectId)
      run = createRun({
        projectId: existing.projectId,
        authMode: project?.requiresAuth ? 'credentialed' : 'none',
      })
      setRunStatus(run.id, 'finished')
    }
    recordResult(run.id, existing.id, {
      verdict,
      confidence: 1,
      reasons,
    })

    appendAudit({
      projectId: existing.projectId,
      kind: 'resolved',
      caseId: existing.id,
      text: `${existing.id} resolved by human → ${verdict}${note ? ` — ${note}` : ''}`,
    })

    // If clients are watching this run, reflect the resolution live.
    broadcast(run.id, {
      type: 'case_status',
      caseId: existing.id,
      status,
      confidence: 1,
    })

    return c.json(updated)
  }),
)

registerRoutes('/cases', router)
