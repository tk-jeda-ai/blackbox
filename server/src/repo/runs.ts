// ─────────────────────────────────────────────────────────────────────────────
// Runs + results repo. A run is one execution pass over a project's AI cases.
// Creating a run snapshots the eligible cases into queued result rows; the run
// lane then drives each to a verdict. The run row also persists seq_counter so
// the WS hub can restore monotonic sequence numbers across reconnects.
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, get, run as exec, tx } from '../db/index.ts'
import { mapRun, type RunRow, type ResultRow } from './rows.ts'
import { listCases } from './cases.ts'
import type { AuthMode, Run, RunStatus } from '@shared/types.ts'

export type { ResultRow } from './rows.ts'

export interface CreateRun {
  projectId: string
  authMode: AuthMode
  credentialId?: string
}

export function getRun(id: string): Run | undefined {
  const row = get<RunRow>(`SELECT * FROM runs WHERE id = ?`, [id])
  return row ? mapRun(row) : undefined
}

/**
 * Create a run + queued result rows for every AI-assigned case on the board.
 * Human/manual cases are excluded — the agent doesn't execute those.
 */
export function createRun(input: CreateRun): Run {
  const id = `run_${nanoid(10)}`
  const createdAt = new Date().toISOString()
  return tx(() => {
    exec(
      `INSERT INTO runs (id, project_id, status, auth_mode, credential_id, seq_counter, created_at)
       VALUES (?, ?, 'created', ?, ?, 0, ?)`,
      [id, input.projectId, input.authMode, input.credentialId ?? null, createdAt],
    )
    const aiCases = listCases(input.projectId).filter(
      (c) => c.assignee.type === 'ai',
    )
    for (const c of aiCases) {
      exec(
        `INSERT INTO results
          (id, run_id, case_id, verdict, reasons_json, created_at)
         VALUES (?, ?, ?, 'queued', '[]', ?)`,
        [`res_${nanoid(10)}`, id, c.id, createdAt],
      )
    }
    return getRun(id)!
  })
}

export function setRunStatus(id: string, status: RunStatus): void {
  exec(`UPDATE runs SET status = ? WHERE id = ?`, [status, id])
}

export function setRunSeq(id: string, seq: number): void {
  exec(`UPDATE runs SET seq_counter = ? WHERE id = ?`, [seq, id])
}

/** The most-recent run for a project (for snapshot/report lookups). */
export function latestRun(projectId: string): Run | undefined {
  const row = get<RunRow>(
    `SELECT * FROM runs WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`,
    [projectId],
  )
  return row ? mapRun(row) : undefined
}

export function listResults(runId: string): ResultRow[] {
  return all<ResultRow>(
    `SELECT * FROM results WHERE run_id = ? ORDER BY rowid ASC`,
    [runId],
  )
}

export interface VerdictRecord {
  verdict: 'pass' | 'fail' | 'escalate'
  confidence?: number
  reasons?: string[]
  humanBrief?: string
  escalationReason?: string
  screenshot?: string
}

/**
 * Persist a verdict for a case within a run. Used by the run lane after each
 * case completes and by /resolve when a human adjudicates an escalated case
 * (writing against the project's latest run). Returns the result id.
 */
export function recordResult(
  runId: string,
  caseId: string,
  v: VerdictRecord,
): string {
  const id = `res_${nanoid(10)}`
  exec(
    `INSERT INTO results
      (id, run_id, case_id, verdict, confidence, reasons_json,
       human_brief, escalation_reason, screenshot, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      runId,
      caseId,
      v.verdict,
      v.confidence ?? null,
      JSON.stringify(v.reasons ?? []),
      v.humanBrief ?? null,
      v.escalationReason ?? null,
      v.screenshot ?? null,
      new Date().toISOString(),
    ],
  )
  return id
}
