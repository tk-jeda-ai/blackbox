// ─────────────────────────────────────────────────────────────────────────────
// /api/runs router — run lifecycle. A run is one execution pass over a project's
// AI-assigned cases.
//
//   POST /api/runs            create a run (+ queued result rows) → { runId }
//   POST /api/runs/:id/start  hand the run to the orchestrator (run lane)
//   GET  /api/runs/:id        the run + its result rows (report/reconnect view)
//
// Handlers stay thin: validate → repo → (audit) → respond. Starting a run is
// fail-soft: if the run lane isn't present we still return the created run so the
// board reflects the queued state; the route just notes the orchestrator was a
// no-op. Registered under /runs via the foundation seam.
// ─────────────────────────────────────────────────────────────────────────────

import { Hono } from 'hono'
import { z } from 'zod'
import { registerRoutes } from './registry.ts'
import { handler, notFound, param, parseBody, HttpError } from './_shared.ts'
import { getProject } from '../repo/projects.ts'
import { getCredentialMeta } from '../repo/credentials.ts'
import { createRun, getRun, listResults } from '../repo/runs.ts'
import { appendAudit } from '../repo/audit.ts'
import { startRunOrchestrator } from './integrations.ts'
import { mapResult } from '../repo/rows.ts'
import type { AuthMode } from '@shared/types.ts'

const router = new Hono()

// ── Schemas ──────────────────────────────────────────────────────────────────

const createRunSchema = z.object({
  projectId: z.string().min(1),
  credentialId: z.string().min(1).optional(),
})

// ── POST /runs ───────────────────────────────────────────────────────────────
// Creates the run row and snapshots the project's AI cases into queued results.

router.post(
  '/',
  handler(async (c) => {
    const { projectId, credentialId } = await parseBody(c, createRunSchema)

    const project = getProject(projectId)
    if (!project) notFound('Project')

    // If a credential was supplied it must belong to this project.
    if (credentialId) {
      const cred = getCredentialMeta(credentialId)
      if (!cred || cred.projectId !== projectId) {
        throw new HttpError(422, 'Credential does not belong to this project')
      }
    }

    const authMode: AuthMode = credentialId ? 'credentialed' : 'none'
    const run = createRun({
      projectId,
      authMode,
      ...(credentialId ? { credentialId } : {}),
    })

    appendAudit({
      projectId,
      kind: 'ran',
      text: `Run ${run.id} created (${authMode})`,
    })

    return c.json({ runId: run.id }, 201)
  }),
)

// ── POST /runs/:id/start ─────────────────────────────────────────────────────
// Hands the run to the orchestrator. Fire-and-forget on the orchestrator side:
// the run drives the browser and streams live updates over the WebSocket. We
// return immediately so the client can connect its socket and watch.

router.post(
  '/:id/start',
  handler(async (c) => {
    const run = getRun(param(c, 'id'))
    if (!run) notFound('Run')

    const started = await startRunOrchestrator(run.id)
    if (!started) {
      // Run lane absent — the queued run is persisted; we just can't drive yet.
      return c.json(
        {
          runId: run.id,
          started: false,
          notice:
            'Run orchestrator unavailable — run created with queued cases but not executed.',
        },
        202,
      )
    }

    return c.json({ runId: run.id, started: true })
  }),
)

// ── GET /runs/:id ────────────────────────────────────────────────────────────
// The run plus its result rows (verdicts/evidence). Powers the report view and a
// client reconnecting mid-run that wants the persisted state.

router.get(
  '/:id',
  handler((c) => {
    const run = getRun(param(c, 'id'))
    if (!run) notFound('Run')
    const results = listResults(run.id).map(mapResult)
    return c.json({ ...run, results })
  }),
)

registerRoutes('/runs', router)
