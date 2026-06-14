// ─────────────────────────────────────────────────────────────────────────────
// Cases repo — the heart of the board. Test cases carry their generated content
// (steps/acceptance), assignment, live status, and (post-run) the verdict
// evidence (confidence/reasons/screenshot/brief). Status transitions flow through
// here; the run lane also updates these rows as it executes.
// ─────────────────────────────────────────────────────────────────────────────

import { nanoid } from 'nanoid'
import { all, get, run, tx } from '../db/index.ts'
import { mapCase, type CaseRow } from './rows.ts'
import type {
  AgentAction,
  Assignee,
  CaseStatus,
  EscalationReason,
  Priority,
  TestCase,
} from '@shared/types.ts'

/** Shape used to create a case (manual create or generated). */
export interface NewCase {
  id?: string
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: Assignee
  status?: CaseStatus
  expectedOutcome?: TestCase['expectedOutcome']
}

/** Partial update — only provided keys are written. */
export interface CasePatch {
  title?: string
  steps?: string[]
  acceptance?: string[]
  priority?: Priority
  assignee?: Assignee
  status?: CaseStatus
  confidence?: number | null
  reasons?: string[]
  humanBrief?: string | null
  escalationReason?: EscalationReason | null
  screenshot?: string | null
  actions?: AgentAction[]
  expectedOutcome?: TestCase['expectedOutcome'] | null
}

export function listCases(projectId: string): TestCase[] {
  return all<CaseRow>(
    `SELECT * FROM test_cases WHERE project_id = ? ORDER BY position ASC, rowid ASC`,
    [projectId],
  ).map(mapCase)
}

export function getCase(id: string): TestCase | undefined {
  const row = get<CaseRow>(`SELECT * FROM test_cases WHERE id = ?`, [id])
  return row ? mapCase(row) : undefined
}

/** Next free position for a project's board (append to the end). */
function nextPosition(projectId: string): number {
  const row = get<{ max: number | null }>(
    `SELECT MAX(position) AS max FROM test_cases WHERE project_id = ?`,
    [projectId],
  )
  return (row?.max ?? -1) + 1
}

/** Default status for a freshly-created case given its assignee. */
function defaultStatus(assignee: Assignee): CaseStatus {
  return assignee.type === 'human' ? 'manual' : 'queued'
}

export function createCase(projectId: string, input: NewCase): TestCase {
  const id = input.id ?? `TC-${nanoid(6)}`
  const status = input.status ?? defaultStatus(input.assignee)
  const position = nextPosition(projectId)
  run(
    `INSERT INTO test_cases
      (id, project_id, title, steps_json, acceptance_json, priority,
       assignee_type, assignee_name, status, reasons_json, actions_json,
       expected_outcome, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?, ?)`,
    [
      id,
      projectId,
      input.title,
      JSON.stringify(input.steps),
      JSON.stringify(input.acceptance),
      input.priority,
      input.assignee.type,
      input.assignee.name,
      status,
      input.expectedOutcome ?? null,
      position,
    ],
  )
  return getCase(id)!
}

/**
 * Replace the generated set for a project: delete existing AI/queued generated
 * cases is risky, so generation REPLACES all cases for the project in a tx
 * (generation is the authoritative producer of the board). Positions are the
 * array index. Returns the saved cases.
 */
export function replaceCases(
  projectId: string,
  cases: NewCase[],
): TestCase[] {
  return tx(() => {
    run(`DELETE FROM test_cases WHERE project_id = ?`, [projectId])
    const saved: TestCase[] = []
    cases.forEach((input, idx) => {
      const id = input.id ?? `TC-${String(idx + 1).padStart(2, '0')}`
      const status = input.status ?? defaultStatus(input.assignee)
      run(
        `INSERT INTO test_cases
          (id, project_id, title, steps_json, acceptance_json, priority,
           assignee_type, assignee_name, status, reasons_json, actions_json,
           expected_outcome, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?, ?)`,
        [
          id,
          projectId,
          input.title,
          JSON.stringify(input.steps),
          JSON.stringify(input.acceptance),
          input.priority,
          input.assignee.type,
          input.assignee.name,
          status,
          input.expectedOutcome ?? null,
          idx,
        ],
      )
      saved.push(getCase(id)!)
    })
    return saved
  })
}

/** Map a CasePatch to (column, value) pairs, JSON-encoding where needed. */
function patchColumns(patch: CasePatch): Array<[string, unknown]> {
  const cols: Array<[string, unknown]> = []
  if (patch.title !== undefined) cols.push(['title', patch.title])
  if (patch.steps !== undefined) cols.push(['steps_json', JSON.stringify(patch.steps)])
  if (patch.acceptance !== undefined)
    cols.push(['acceptance_json', JSON.stringify(patch.acceptance)])
  if (patch.priority !== undefined) cols.push(['priority', patch.priority])
  if (patch.assignee !== undefined) {
    cols.push(['assignee_type', patch.assignee.type])
    cols.push(['assignee_name', patch.assignee.name])
  }
  if (patch.status !== undefined) cols.push(['status', patch.status])
  if (patch.confidence !== undefined) cols.push(['confidence', patch.confidence])
  if (patch.reasons !== undefined) cols.push(['reasons_json', JSON.stringify(patch.reasons)])
  if (patch.humanBrief !== undefined) cols.push(['human_brief', patch.humanBrief])
  if (patch.escalationReason !== undefined)
    cols.push(['escalation_reason', patch.escalationReason])
  if (patch.screenshot !== undefined) cols.push(['screenshot', patch.screenshot])
  if (patch.actions !== undefined) cols.push(['actions_json', JSON.stringify(patch.actions)])
  if (patch.expectedOutcome !== undefined)
    cols.push(['expected_outcome', patch.expectedOutcome])
  return cols
}

/** Apply a partial update. Returns the updated case, or undefined if not found. */
export function patchCase(id: string, patch: CasePatch): TestCase | undefined {
  const existing = getCase(id)
  if (!existing) return undefined
  const cols = patchColumns(patch)
  if (cols.length === 0) return existing
  const setSql = cols.map(([c]) => `${c} = ?`).join(', ')
  const params = cols.map(([, v]) => v as never)
  run(`UPDATE test_cases SET ${setSql} WHERE id = ?`, [...params, id])
  return getCase(id)
}

export function deleteCase(id: string): boolean {
  const res = run(`DELETE FROM test_cases WHERE id = ?`, [id])
  return res.changes > 0
}
