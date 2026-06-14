// ─────────────────────────────────────────────────────────────────────────────
// REST client — typed wrapper over the local Node backend's /api surface.
//
// Base URL comes from VITE_API_BASE (default http://localhost:8787). Every method
// returns parsed JSON typed against the shared contract (@shared/types). The
// server never returns passwords/ciphertext, so credential responses are metadata
// only (CredentialMeta). Errors throw ApiError with the HTTP status + server text.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  Project,
  KnowledgeItem,
  TestCase,
  Assignee,
  Priority,
  AuditEvent,
  CredentialMeta,
  Run,
} from '@shared/types'

// Vite injects import.meta.env; fall back to localhost for the standard dev port.
const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:8787'

export class ApiError extends Error {
  readonly status: number
  readonly body?: unknown
  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const init: RequestInit = { method, signal }
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' }
    init.body = JSON.stringify(body)
  }

  let res: Response
  try {
    res = await fetch(`${API_BASE}/api${path}`, init)
  } catch (err) {
    // Network/CORS failure (server down) — surface a clean, typed error.
    throw new ApiError(0, `Network error calling ${method} ${path}: ${(err as Error).message}`)
  }

  const text = await res.text()
  let parsed: unknown = undefined
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = text
    }
  }

  if (!res.ok) {
    const msg =
      (parsed && typeof parsed === 'object' && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : undefined) ?? `${method} ${path} → ${res.status}`
    throw new ApiError(res.status, msg, parsed)
  }

  return parsed as T
}

// ── Input shapes (mirror the REST contract bodies) ────────────────────────────

export interface NewProjectInput {
  name: string
  targetUrl: string
  seeded: boolean
  requiresAuth?: boolean
}

export interface NewCaseInput {
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: Assignee
}

export interface NewCredentialInput {
  label: string
  username: string
  password: string
  loginUrl?: string
}

export interface CreateRunInput {
  projectId: string
  credentialId?: string
}

// ── Typed API surface ─────────────────────────────────────────────────────────

export const api = {
  // Health
  health: () => request<{ ok: boolean }>('GET', '/health'),

  // Projects
  listProjects: () => request<Project[]>('GET', '/projects'),
  getProject: (id: string) => request<Project>('GET', `/projects/${id}`),
  createProject: (input: NewProjectInput) =>
    request<Project>('POST', '/projects', input),

  // Discovery + knowledge
  discover: (projectId: string) =>
    request<KnowledgeItem[]>('POST', `/projects/${projectId}/discover`),
  getKnowledge: (projectId: string) =>
    request<KnowledgeItem[]>('GET', `/projects/${projectId}/knowledge`),
  setKnowledge: (projectId: string, items: KnowledgeItem[]) =>
    request<KnowledgeItem[]>('PUT', `/projects/${projectId}/knowledge`, { items }),

  // Plan generation + cases
  generatePlan: (projectId: string) =>
    request<TestCase[]>('POST', `/projects/${projectId}/generate`),
  getCases: (projectId: string) =>
    request<TestCase[]>('GET', `/projects/${projectId}/cases`),
  createCase: (projectId: string, input: NewCaseInput) =>
    request<TestCase>('POST', `/projects/${projectId}/cases`, input),
  patchCase: (caseId: string, patch: Partial<TestCase>) =>
    request<TestCase>('PATCH', `/cases/${caseId}`, patch),
  deleteCase: (caseId: string) =>
    request<{ ok: boolean }>('DELETE', `/cases/${caseId}`),
  assignCase: (caseId: string, assignee: Assignee) =>
    request<TestCase>('POST', `/cases/${caseId}/assign`, { assignee }),
  resolveCase: (caseId: string, verdict: 'pass' | 'fail', note: string) =>
    request<TestCase>('POST', `/cases/${caseId}/resolve`, { verdict, note }),

  // Runs
  createRun: (input: CreateRunInput) =>
    request<{ runId: string }>('POST', '/runs', input),
  startRun: (runId: string) =>
    request<{ ok: boolean }>('POST', `/runs/${runId}/start`),
  getRun: (runId: string) => request<Run>('GET', `/runs/${runId}`),

  // Audit
  getAudit: (projectId: string) =>
    request<AuditEvent[]>('GET', `/projects/${projectId}/audit`),

  // Credentials (metadata only on read)
  listCredentials: (projectId: string) =>
    request<CredentialMeta[]>('GET', `/projects/${projectId}/credentials`),
  createCredential: (projectId: string, input: NewCredentialInput) =>
    request<CredentialMeta>('POST', `/projects/${projectId}/credentials`, input),
  activateCredential: (credentialId: string) =>
    request<{ ok: boolean }>('POST', `/credentials/${credentialId}/activate`),
  deleteCredential: (credentialId: string) =>
    request<{ ok: boolean }>('DELETE', `/credentials/${credentialId}`),
}

export { API_BASE }
