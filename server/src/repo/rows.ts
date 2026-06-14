// ─────────────────────────────────────────────────────────────────────────────
// Row mappers — translate raw SQLite rows (snake_case, JSON strings, 0/1 ints)
// into the camelCase domain shapes from @shared/types. Centralised so every repo
// reads/writes columns consistently and JSON/boolean coercion lives in one place.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  AgentAction,
  Assignee,
  AuditEvent,
  CaseStatus,
  CredentialMeta,
  EscalationReason,
  KnowledgeItem,
  Priority,
  Project,
  Run,
  RunStatus,
  TestCase,
} from '@shared/types.ts'

// ── Raw row shapes (as stored) ───────────────────────────────────────────────

export interface ProjectRow {
  id: string
  name: string
  target_url: string
  created_at: string
  seeded: number
  requires_auth: number
}

export interface KnowledgeRow {
  id: string
  project_id: string
  kind: string
  title: string
  detail: string
  included: number
}

export interface CaseRow {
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

export interface RunRow {
  id: string
  project_id: string
  status: string
  auth_mode: string
  credential_id: string | null
  seq_counter: number
  created_at: string
}

export interface AuditRow {
  id: string
  project_id: string
  ts: string
  kind: string
  case_id: string | null
  text: string
}

export interface CredentialRow {
  id: string
  project_id: string
  label: string
  username: string
  ciphertext: string
  login_url: string | null
  active: number
  created_at: string
}

export interface ResultRow {
  id: string
  run_id: string
  case_id: string
  verdict: string
  confidence: number | null
  reasons_json: string
  human_brief: string | null
  escalation_reason: string | null
  screenshot: string | null
  created_at: string
}

/** Camel-cased result view returned over HTTP (GET /api/runs/:id). */
export interface ResultView {
  id: string
  runId: string
  caseId: string
  verdict: string
  confidence?: number
  reasons: string[]
  humanBrief?: string
  escalationReason?: EscalationReason
  screenshot?: string
  createdAt: string
}

// ── Safe JSON parse (fail-soft to a default) ─────────────────────────────────

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

// ── Mappers ──────────────────────────────────────────────────────────────────

export function mapProject(r: ProjectRow): Project {
  return {
    id: r.id,
    name: r.name,
    targetUrl: r.target_url,
    createdAt: r.created_at,
    seeded: r.seeded === 1,
    requiresAuth: r.requires_auth === 1,
  }
}

export function mapKnowledge(r: KnowledgeRow): KnowledgeItem {
  return {
    id: r.id,
    kind: r.kind === 'usecase' ? 'usecase' : 'feature',
    title: r.title,
    detail: r.detail,
    included: r.included === 1,
  }
}

export function mapCase(r: CaseRow): TestCase {
  const assignee: Assignee = {
    type: r.assignee_type === 'human' ? 'human' : 'ai',
    name: r.assignee_name,
  }
  const tc: TestCase = {
    id: r.id,
    projectId: r.project_id,
    title: r.title,
    steps: parseJson<string[]>(r.steps_json, []),
    acceptance: parseJson<string[]>(r.acceptance_json, []),
    priority: r.priority as Priority,
    assignee,
    status: r.status as CaseStatus,
    reasons: parseJson<string[]>(r.reasons_json, []),
    actions: parseJson<AgentAction[]>(r.actions_json, []),
  }
  if (r.confidence !== null) tc.confidence = r.confidence
  if (r.human_brief) tc.humanBrief = r.human_brief
  if (r.escalation_reason)
    tc.escalationReason = r.escalation_reason as EscalationReason
  if (r.screenshot) tc.screenshot = r.screenshot
  if (r.expected_outcome)
    tc.expectedOutcome = r.expected_outcome as TestCase['expectedOutcome']
  return tc
}

export function mapRun(r: RunRow): Run {
  const run: Run = {
    id: r.id,
    projectId: r.project_id,
    status: r.status as RunStatus,
    authMode: r.auth_mode === 'credentialed' ? 'credentialed' : 'none',
    createdAt: r.created_at,
  }
  if (r.credential_id) run.credentialId = r.credential_id
  return run
}

export function mapAudit(r: AuditRow): AuditEvent {
  const ev: AuditEvent = {
    id: r.id,
    ts: r.ts,
    kind: r.kind as AuditEvent['kind'],
    text: r.text,
  }
  if (r.case_id) ev.caseId = r.case_id
  return ev
}

export function mapCredential(r: CredentialRow): CredentialMeta {
  const meta: CredentialMeta = {
    id: r.id,
    projectId: r.project_id,
    label: r.label,
    username: r.username,
    createdAt: r.created_at,
    active: r.active === 1,
  }
  if (r.login_url) meta.loginUrl = r.login_url
  return meta
}

export function mapResult(r: ResultRow): ResultView {
  const view: ResultView = {
    id: r.id,
    runId: r.run_id,
    caseId: r.case_id,
    verdict: r.verdict,
    reasons: parseJson<string[]>(r.reasons_json, []),
    createdAt: r.created_at,
  }
  if (r.confidence !== null) view.confidence = r.confidence
  if (r.human_brief) view.humanBrief = r.human_brief
  if (r.escalation_reason)
    view.escalationReason = r.escalation_reason as EscalationReason
  if (r.screenshot) view.screenshot = r.screenshot
  return view
}
