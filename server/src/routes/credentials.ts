// ─────────────────────────────────────────────────────────────────────────────
// /api/credentials router — operations on a single stored credential by id.
//
//   POST   /api/credentials/:cid/activate  make this the run's credential
//   DELETE /api/credentials/:cid           remove a stored credential
//
// Create + list live under the project (POST/GET /api/projects/:id/credentials).
// The password/ciphertext is NEVER returned: these handlers expose CredentialMeta
// (label/username/loginUrl) only. Registered under /credentials via the seam.
// ─────────────────────────────────────────────────────────────────────────────

import { Hono } from 'hono'
import { registerRoutes } from './registry.ts'
import { handler, notFound, param } from './_shared.ts'
import {
  activateCredential,
  deleteCredential,
  getCredentialMeta,
} from '../repo/credentials.ts'
import { appendAudit } from '../repo/audit.ts'

const router = new Hono()

// ── POST /credentials/:cid/activate ──────────────────────────────────────────
// Marks one credential active for its project (deactivating the rest), so the
// next run picks it up. Returns the updated metadata (never the secret).

router.post(
  '/:cid/activate',
  handler((c) => {
    const cid = param(c, 'cid')
    const existing = getCredentialMeta(cid)
    if (!existing) notFound('Credential')

    const meta = activateCredential(cid)
    if (!meta) notFound('Credential')

    appendAudit({
      projectId: meta.projectId,
      kind: 'assigned',
      text: `Credential "${meta.label}" activated for runs (${meta.username})`,
    })

    return c.json(meta)
  }),
)

// ── DELETE /credentials/:cid ─────────────────────────────────────────────────

router.delete(
  '/:cid',
  handler((c) => {
    const cid = param(c, 'cid')
    const existing = getCredentialMeta(cid)
    if (!existing) notFound('Credential')

    deleteCredential(cid)
    appendAudit({
      projectId: existing.projectId,
      kind: 'created',
      text: `Credential "${existing.label}" removed`,
    })

    return c.json({ ok: true })
  }),
)

registerRoutes('/credentials', router)
