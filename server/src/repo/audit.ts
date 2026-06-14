// ─────────────────────────────────────────────────────────────────────────────
// Audit repo — append-only project event trail. Every mutation of consequence
// (create / assign / run / verdict / resolve) writes one row here, giving the
// report + audit-trail view its data and the demo its provenance story.
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, run } from '../db/index.ts'
import { mapAudit, type AuditRow } from './rows.ts'
import type { AuditEvent } from '@shared/types.ts'

export interface AppendAudit {
  projectId: string
  kind: AuditEvent['kind']
  text: string
  caseId?: string
  ts?: string
}

/** Append an audit event and return the persisted shape. */
export function appendAudit(input: AppendAudit): AuditEvent {
  const id = `au_${nanoid(10)}`
  const ts = input.ts ?? new Date().toISOString()
  run(
    `INSERT INTO audit_events (id, project_id, ts, kind, case_id, text)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, input.projectId, ts, input.kind, input.caseId ?? null, input.text],
  )
  return mapAudit({
    id,
    project_id: input.projectId,
    ts,
    kind: input.kind,
    case_id: input.caseId ?? null,
    text: input.text,
  })
}

/** All audit events for a project, newest first. */
export function listAudit(projectId: string): AuditEvent[] {
  return all<AuditRow>(
    `SELECT * FROM audit_events WHERE project_id = ? ORDER BY ts DESC, rowid DESC`,
    [projectId],
  ).map(mapAudit)
}
