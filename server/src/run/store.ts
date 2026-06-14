// ─────────────────────────────────────────────────────────────────────────────
// Run store — the DB read/write surface the orchestrator uses.
//
// Centralises the SQL so the run loop reads cleanly and persist-then-broadcast
// ordering is easy to audit. JSON columns are (de)serialised here; the rest of
// the run lane works with domain shapes only.
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, get, run as dbRun } from '../db/index.ts'
import type {
  AgentAction,
  AuditEvent,
  CaseStatus,
  EscalationReason,
  Run,
  TestCase,
} from '@shared/types.ts'

// ── Row shapes (snake_case as stored) ────────────────────────────────────────

interface RunRow {
  id: string
  project_id: string
  status: string
  auth_mode: string
  credential_id: string | null
  seq_counter: number
  created_at: string
}

interface CaseRow {
  id: string
  project_id: string
  title: string
  steps_json: string
  acceptance_json: string
  priority: string
  assignee_type: string
  assignee_name: string
  status: string
  confidence: number | null
  reasons_json: string
  human_brief: string | null
  escalation_reason: string | null
  screenshot: string | null
  actions_json: string
  expected_outcome: string | null
  position: number
}

interface ProjectRow {
  id: string
  name: string
  target_url: string
  created_at: string
  seeded: number
  requires_auth: number
}

function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}

function rowToCase(r: CaseRow): TestCase {
  return {
    id: r.id,
    projectId: r.project_id,
    title: r.title,
    steps: parseJson<string[]>(r.steps_json, []),
    acceptance: parseJson<string[]>(r.acceptance_json, []),
    priority: r.priority as TestCase['priority'],
    assignee: { type: r.assignee_type as 'ai' | 'human', name: r.assignee_name },
    status: r.status as CaseStatus,
    confidence: r.confidence ?? undefined,
    reasons: parseJson<string[]>(r.reasons_json, []),
    humanBrief: r.human_brief ?? undefined,
    escalationReason: (r.escalation_reason as EscalationReason) ?? undefined,
    screenshot: r.screenshot ?? undefined,
    actions: parseJson<AgentAction[]>(r.actions_json, []),
    expectedOutcome: (r.expected_outcome as TestCase['expectedOutcome']) ?? undefined,
  }
}

// ── Reads ────────────────────────────────────────────────────────────────────

export function getRun(runId: string): Run | undefined {
  const r = get<RunRow>('SELECT * FROM runs WHERE id = ?', [runId])
  if (!r) return undefined
  return {
    id: r.id,
    projectId: r.project_id,
    status: r.status as Run['status'],
    authMode: r.auth_mode as Run['authMode'],
    credentialId: r.credential_id ?? undefined,
    createdAt: r.created_at,
  }
}

export function getRunSeq(runId: string): number {
  const r = get<{ seq_counter: number }>(
    'SELECT seq_counter FROM runs WHERE id = ?',
    [runId],
  )
  return r?.seq_counter ?? 0
}

export function getProjectTargetUrl(projectId: string): string {
  const p = get<ProjectRow>('SELECT * FROM projects WHERE id = ?', [projectId])
  return p?.target_url ?? 'http://localhost:8787/sample/'
}

export function getCase(caseId: string): TestCase | undefined {
  const r = get<CaseRow>('SELECT * FROM test_cases WHERE id = ?', [caseId])
  return r ? rowToCase(r) : undefined
}

/** All cases for a project, ordered by board position. */
export function getProjectCases(projectId: string): TestCase[] {
  const rows = all<CaseRow>(
    'SELECT * FROM test_cases WHERE project_id = ? ORDER BY position ASC',
    [projectId],
  )
  return rows.map(rowToCase)
}

/** AI-assigned cases eligible to be executed by the agent, in board order. */
export function getRunnableCases(projectId: string): TestCase[] {
  return getProjectCases(projectId).filter(
    (c) => c.assignee.type === 'ai' && c.status !== 'manual',
  )
}

// ── Writes ───────────────────────────────────────────────────────────────────

export function setRunStatus(runId: string, status: Run['status']): void {
  dbRun('UPDATE runs SET status = ? WHERE id = ?', [status, runId])
}

/** Persist the current monotonic seq so reconnects can resume replay. */
export function setRunSeq(runId: string, seq: number): void {
  dbRun('UPDATE runs SET seq_counter = ? WHERE id = ?', [seq, runId])
}

export function setCaseStatus(
  caseId: string,
  status: CaseStatus,
  fields?: {
    confidence?: number
    escalationReason?: EscalationReason | null
  },
): void {
  if (fields && (fields.confidence !== undefined || fields.escalationReason !== undefined)) {
    dbRun(
      `UPDATE test_cases
         SET status = ?,
             confidence = COALESCE(?, confidence),
             escalation_reason = ?
       WHERE id = ?`,
      [
        status,
        fields.confidence ?? null,
        fields.escalationReason ?? null,
        caseId,
      ],
    )
  } else {
    dbRun('UPDATE test_cases SET status = ? WHERE id = ?', [status, caseId])
  }
}

/** Append one action to a case's actions_json log. */
export function appendCaseAction(caseId: string, action: AgentAction): void {
  const row = get<{ actions_json: string }>(
    'SELECT actions_json FROM test_cases WHERE id = ?',
    [caseId],
  )
  const actions = parseJson<AgentAction[]>(row?.actions_json, [])
  actions.push(action)
  dbRun('UPDATE test_cases SET actions_json = ? WHERE id = ?', [
    JSON.stringify(actions),
    caseId,
  ])
}

/** Replace a case's recorded actions log (used to reset before a fresh run). */
export function resetCaseActions(caseId: string): void {
  dbRun('UPDATE test_cases SET actions_json = ? WHERE id = ?', ['[]', caseId])
}

export interface ResultRecord {
  runId: string
  caseId: string
  verdict: 'pass' | 'fail' | 'escalate'
  confidence: number
  reasons: string[]
  humanBrief?: string
  escalationReason?: EscalationReason
  screenshot?: string
}

/** Persist a result row AND fold the verdict onto the case (for the board). */
export function recordResult(rec: ResultRecord): void {
  const now = new Date().toISOString()
  // Run-create snapshots one `queued` result row per AI case. Update that row in
  // place rather than inserting a duplicate, so GET /api/runs/:id returns exactly
  // one result per case (the report/reconnect view depends on this). Fall back to
  // an INSERT only if the placeholder is somehow absent (e.g. a /resolve-driven
  // write against the latest run, or a case added after run-create).
  const existing = get<{ id: string }>(
    'SELECT id FROM results WHERE run_id = ? AND case_id = ? ORDER BY rowid ASC LIMIT 1',
    [rec.runId, rec.caseId],
  )
  if (existing) {
    dbRun(
      `UPDATE results
         SET verdict = ?, confidence = ?, reasons_json = ?,
             human_brief = ?, escalation_reason = ?, screenshot = ?, created_at = ?
       WHERE id = ?`,
      [
        rec.verdict,
        rec.confidence,
        JSON.stringify(rec.reasons),
        rec.humanBrief ?? null,
        rec.escalationReason ?? null,
        rec.screenshot ?? null,
        now,
        existing.id,
      ],
    )
  } else {
    dbRun(
      `INSERT INTO results
         (id, run_id, case_id, verdict, confidence, reasons_json,
          human_brief, escalation_reason, screenshot, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nanoid(),
        rec.runId,
        rec.caseId,
        rec.verdict,
        rec.confidence,
        JSON.stringify(rec.reasons),
        rec.humanBrief ?? null,
        rec.escalationReason ?? null,
        rec.screenshot ?? null,
        now,
      ],
    )
  }

  const caseStatus: CaseStatus =
    rec.verdict === 'pass' ? 'pass' : rec.verdict === 'fail' ? 'fail' : 'needs_human'

  dbRun(
    `UPDATE test_cases
       SET status = ?,
           confidence = ?,
           reasons_json = ?,
           human_brief = ?,
           escalation_reason = ?,
           screenshot = COALESCE(?, screenshot)
     WHERE id = ?`,
    [
      caseStatus,
      rec.confidence,
      JSON.stringify(rec.reasons),
      rec.humanBrief ?? null,
      rec.escalationReason ?? null,
      rec.screenshot ?? null,
      rec.caseId,
    ],
  )
}

/** Write an audit row (project-scoped). */
export function addAudit(
  projectId: string,
  kind: AuditEvent['kind'],
  text: string,
  caseId?: string,
): void {
  dbRun(
    `INSERT INTO audit_events (id, project_id, ts, kind, case_id, text)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [nanoid(), projectId, new Date().toISOString(), kind, caseId ?? null, text],
  )
}
