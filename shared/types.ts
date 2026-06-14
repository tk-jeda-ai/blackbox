// ─────────────────────────────────────────────────────────────────────────────
// BlackBox — shared contract.
//
// Single source of truth for the domain + wire-protocol types. Imported by BOTH
// the Node server and the frontend adapter. The domain shapes mirror the
// frontend mock at src/mock/data.ts EXACTLY so the two interoperate without any
// translation layer.
// ─────────────────────────────────────────────────────────────────────────────

// ── Domain types (mirror src/mock/data.ts) ──────────────────────────────────

export type AssigneeType = 'ai' | 'human'

export interface Assignee {
  type: AssigneeType
  name: string
}

export type CaseStatus =
  | 'queued'
  | 'running'
  | 'pass'
  | 'fail'
  | 'needs_human'
  | 'manual'

export type Priority = 'high' | 'medium' | 'low'

export type EscalationReason = 'low_confidence' | 'blocked' | 'judgment_call'

export type AgentActionKind =
  | 'navigate'
  | 'click'
  | 'type'
  | 'assert'
  | 'screenshot'
  | 'escalate'

export interface AgentAction {
  kind: AgentActionKind
  detail: string
  /** offset in seconds from run start — purely for display */
  at: number
}

export interface Project {
  id: string
  name: string
  targetUrl: string
  createdAt: string
  seeded?: boolean
  /** short summary of the most recent run, shown on the home cards */
  lastRun?: string
  /** target requires authentication before the agent can drive it */
  requiresAuth?: boolean
}

export interface KnowledgeItem {
  id: string
  kind: 'feature' | 'usecase'
  title: string
  detail: string
  included: boolean
}

export interface TestCase {
  id: string
  projectId: string
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: Assignee
  status: CaseStatus
  confidence?: number
  reasons?: string[]
  humanBrief?: string
  escalationReason?: EscalationReason
  screenshot?: string
  actions?: AgentAction[]
  /**
   * What a faked/seeded agent run should resolve this case to. Drives the
   * deterministic run animation when running offline (no real browser/Opus).
   */
  expectedOutcome?: 'pass' | 'fail' | 'needs_human'
}

export interface AuditEvent {
  id: string
  ts: string
  kind:
    | 'generated'
    | 'assigned'
    | 'ran'
    | 'passed'
    | 'failed'
    | 'escalated'
    | 'resolved'
    | 'created'
  caseId?: string
  text: string
}

// ── Credentials (server-only metadata; password/ciphertext NEVER serialized) ──

export interface CredentialMeta {
  id: string
  projectId: string
  label: string
  username: string
  loginUrl?: string
  createdAt: string
  /** true if this credential is the one the run will use */
  active?: boolean
}

// ── Run lifecycle ────────────────────────────────────────────────────────────

export type RunStatus = 'created' | 'running' | 'finished' | 'aborted'

export type AuthMode = 'none' | 'credentialed'

export interface Run {
  id: string
  projectId: string
  status: RunStatus
  authMode: AuthMode
  credentialId?: string
  createdAt: string
}

// ── Wire protocol ────────────────────────────────────────────────────────────
//
// Server → client events. Every event carries the protocol version, the run it
// belongs to, a monotonic per-run sequence number (for replay/reconnect), and a
// timestamp. The discriminated `type` union is the payload.

export type ServerEvent = {
  v: 1
  runId: string
  seq: number
  ts: string
} & (
  | {
      type: 'snapshot'
      runStatus: string
      cases: {
        id: string
        status: CaseStatus
        confidence?: number
        assignee: Assignee
        priority: Priority
      }[]
    }
  | {
      type: 'case_status'
      caseId: string
      status: CaseStatus
      confidence?: number
      escalationReason?: EscalationReason
    }
  | { type: 'action_log'; caseId: string; action: AgentAction }
  | {
      type: 'frame'
      caseId: string
      mime: 'image/jpeg'
      data: string
      stepHint?: number
    }
  | {
      type: 'verdict'
      caseId: string
      verdict: 'pass' | 'fail' | 'escalate'
      confidence: number
      reasons: string[]
      humanBrief?: string
      screenshot?: string
    }
  | {
      type: 'run_lifecycle'
      runStatus: 'running' | 'finished' | 'aborted'
      summary?: string
    }
  | { type: 'audit'; kind: AuditEvent['kind']; caseId?: string; text: string }
  | { type: 'notice'; level: 'info' | 'warn'; caseId?: string; text: string }
)

// Client → server commands.
export type ClientCommand =
  | { type: 'hello'; v: 1; lastSeq?: number }
  | { type: 'start' }
  | { type: 'abort' }
  | { type: 'set_frame_rate'; hz: 0 | 1 | 2 | 4 }
