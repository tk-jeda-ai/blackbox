// ─────────────────────────────────────────────────────────────────────────────
// Store — the single data-access layer for the whole app.
//
// Every screen reads/writes data ONLY through this context. Today the bodies are
// in-memory (seeded from src/mock/data.ts). To ship for real, replace the method
// bodies with fetch()/WebSocket calls — component code and types do not change.
// ─────────────────────────────────────────────────────────────────────────────

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  seedProjects,
  seedCases,
  seedAudit,
  seedKnowledge,
  seededProjectId,
  type Project,
  type TestCase,
  type AuditEvent,
  type KnowledgeItem,
  type Assignee,
  type CaseStatus,
  type Priority,
} from '@/mock/data'

export type DiscoveryPhase = 'idle' | 'running' | 'review' | 'done'
export type PlanPhase = 'none' | 'generating' | 'ready'

interface NewProjectInput {
  name: string
  targetUrl: string
  seeded: boolean
}

interface StoreValue {
  projects: Project[]
  getProject: (id: string) => Project | undefined
  createProject: (input: NewProjectInput) => Project
  updateProject: (projectId: string, fields: { name?: string; targetUrl?: string }) => void
  deleteProject: (projectId: string) => void
  restartDiscovery: (projectId: string) => void

  getKnowledge: (projectId: string) => KnowledgeItem[]
  setKnowledge: (projectId: string, items: KnowledgeItem[]) => void
  runDiscovery: (projectId: string) => void
  discoveryPhase: (projectId: string) => DiscoveryPhase
  setDiscoveryPhase: (projectId: string, phase: DiscoveryPhase) => void

  getCases: (projectId: string) => TestCase[]
  generatePlan: (projectId: string) => void
  planPhase: (projectId: string) => PlanPhase
  updateCase: (projectId: string, caseId: string, patch: Partial<TestCase>) => void
  reassign: (projectId: string, caseId: string, assignee: Assignee) => void
  createCase: (
    projectId: string,
    input: { title: string; steps: string[]; acceptance: string[]; priority: Priority; assignee: Assignee },
  ) => TestCase
  updateCaseFields: (
    projectId: string,
    caseId: string,
    fields: Partial<Pick<TestCase, 'title' | 'steps' | 'acceptance' | 'priority' | 'assignee'>>,
  ) => void
  deleteCase: (projectId: string, caseId: string) => void

  getAudit: (projectId: string) => AuditEvent[]
  addAudit: (projectId: string, event: Omit<AuditEvent, 'id' | 'ts'>) => void

  /** Current run number for a project (0 = no run dispatched yet). */
  runNumber: (projectId: string) => number
  /**
   * Open a new run boundary: bump the project's run number and write a 'ran'
   * audit event that carries the boundary, so re-runs are distinguishable in the
   * trail. Returns the new run number. Verdicts/screenshots are NOT cleared here
   * — they survive until each requeued case re-resolves. (P1-2)
   */
  beginRun: (projectId: string, queuedCount: number) => number
}

const StoreContext = createContext<StoreValue | null>(null)

// ── Persistence (P1-8) ───────────────────────────────────────────────────────
// The whole store is mirrored to localStorage so a hard reload or a shared
// /p/:id URL survives — created/edited projects no longer vanish into
// "Project not found". One versioned blob; bumping the version invalidates old
// shapes. All access is wrapped so a disabled/quota-full localStorage (or SSR)
// degrades to plain in-memory state instead of throwing.

const PERSIST_KEY = 'blackbox.store.v1'

interface PersistShape {
  projects: Project[]
  knowledge: Record<string, KnowledgeItem[]>
  cases: Record<string, TestCase[]>
  audit: Record<string, AuditEvent[]>
  discovery: Record<string, DiscoveryPhase>
  plan: Record<string, PlanPhase>
  runNumbers: Record<string, number>
  /** Monotonic id counter, persisted so reloaded ids never collide. */
  idCounter: number
  /** Audit clock, persisted so timestamps keep advancing across reloads. */
  clock: number
}

// The fresh-seed snapshot — the single source of truth for first-ever load and
// the shape persistence restores into. Keyed only by the seeded project.
function seedState(): Omit<PersistShape, 'idCounter' | 'clock'> {
  return {
    projects: seedProjects(),
    knowledge: { [seededProjectId]: seedKnowledge() },
    cases: { [seededProjectId]: seedCases() },
    audit: { [seededProjectId]: seedAudit() },
    discovery: { [seededProjectId]: 'done' },
    plan: { [seededProjectId]: 'ready' },
    runNumbers: { [seededProjectId]: 1 },
  }
}

function loadPersisted(): PersistShape | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const raw = window.localStorage.getItem(PERSIST_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistShape>
    if (!parsed || !Array.isArray(parsed.projects)) return null
    const seed = seedState()
    // Fill any missing slice from the seed defaults so an older/partial blob
    // still hydrates cleanly.
    return {
      projects: parsed.projects ?? seed.projects,
      knowledge: parsed.knowledge ?? seed.knowledge,
      cases: parsed.cases ?? seed.cases,
      audit: parsed.audit ?? seed.audit,
      discovery: parsed.discovery ?? seed.discovery,
      plan: parsed.plan ?? seed.plan,
      runNumbers: parsed.runNumbers ?? seed.runNumbers,
      idCounter: typeof parsed.idCounter === 'number' ? parsed.idCounter : 0,
      clock:
        typeof parsed.clock === 'number'
          ? parsed.clock
          : new Date('2026-06-13T10:00:00Z').getTime(),
    }
  } catch {
    return null
  }
}

function savePersisted(shape: PersistShape): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(PERSIST_KEY, JSON.stringify(shape))
  } catch {
    // Quota/private-mode: persistence is best-effort; in-memory state still works.
  }
}

// Monotonic id helper — avoids Date.now()/Math.random for deterministic ids.
// Seeded from `start` so reloaded ('proj-3', 'aud-12', …) ids never collide.
function makeIdFactory(start = 0) {
  let n = start
  return (prefix: string) => `${prefix}-${++n}`
}

// Next unused 'TC-NN' id for a project — monotonic over the existing ids,
// zero-padded to 2, mirroring the seeded board's id scheme.
function nextCaseId(existing: TestCase[]): string {
  const highest = existing.reduce((max, c) => {
    const n = Number.parseInt(c.id.replace(/^TC-/, ''), 10)
    return Number.isFinite(n) && n > max ? n : max
  }, 0)
  return `TC-${String(highest + 1).padStart(2, '0')}`
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  // Hydrate once: persisted blob if present, otherwise the fresh seed. Held in
  // lazy state (not a ref) so it's computed exactly once per provider mount and
  // read during render without tripping the refs-during-render rule. (P1-8)
  const [initial] = useState<PersistShape>(
    () => loadPersisted() ?? { ...seedState(), idCounter: 0, clock: new Date('2026-06-13T10:00:00Z').getTime() },
  )

  // Track the latest id counter so it can be persisted (the factory's internal
  // counter isn't otherwise observable). Bumped on every mint.
  const idCounterRef = useRef(initial.idCounter)
  const [mintId] = useState(() => makeIdFactory(initial.idCounter))
  const nextId = useCallback(
    (prefix: string) => {
      idCounterRef.current += 1
      return mintId(prefix)
    },
    [mintId],
  )

  const [projects, setProjects] = useState<Project[]>(() => initial.projects)
  const [knowledge, setKnowledgeState] = useState<Record<string, KnowledgeItem[]>>(() => initial.knowledge)
  const [cases, setCases] = useState<Record<string, TestCase[]>>(() => initial.cases)
  // Mirror of `cases` so createCase can derive the next 'TC-NN' id from the
  // latest board without depending on `cases` (keeps the callback stable).
  // Synced in an effect (not during render) per the refs-during-render rule.
  const casesRef = useRef(cases)
  useEffect(() => {
    casesRef.current = cases
  }, [cases])
  const [audit, setAudit] = useState<Record<string, AuditEvent[]>>(() => initial.audit)
  const [discovery, setDiscovery] = useState<Record<string, DiscoveryPhase>>(() => initial.discovery)
  const [plan, setPlan] = useState<Record<string, PlanPhase>>(() => initial.plan)
  // Per-project run counter. The seeded board reflects one completed run, so it
  // starts at 1; everything else starts at 0 until its first dispatch. (P1-2)
  const [runNumbers, setRunNumbers] = useState<Record<string, number>>(() => initial.runNumbers)

  // Clock for audit timestamps; advances per event so the trail stays ordered
  // without Date.now() (which is unavailable in this environment's tooling).
  const clock = useRef(initial.clock)
  const stamp = useCallback(() => {
    clock.current += 37_000
    return new Date(clock.current).toISOString()
  }, [])

  // Persist the whole store to localStorage whenever any slice changes, so a
  // hard reload or a shared URL restores exactly what the user built. The id
  // counter and clock are read from their refs at write time (they've already
  // advanced for the change that triggered this effect). (P1-8)
  useEffect(() => {
    savePersisted({
      projects,
      knowledge,
      cases,
      audit,
      discovery,
      plan,
      runNumbers,
      idCounter: idCounterRef.current,
      clock: clock.current,
    })
  }, [projects, knowledge, cases, audit, discovery, plan, runNumbers])

  const getProject = useCallback((id: string) => projects.find((p) => p.id === id), [projects])

  const createProject = useCallback(
    (input: NewProjectInput) => {
      const id = nextId('proj')
      const project: Project = {
        id,
        name: input.name,
        targetUrl: input.targetUrl,
        createdAt: stamp(),
        seeded: input.seeded,
        lastRun: 'No runs yet',
      }
      setProjects((prev) => [project, ...prev])
      setDiscovery((prev) => ({ ...prev, [id]: 'idle' }))
      setPlan((prev) => ({ ...prev, [id]: 'none' }))
      setRunNumbers((prev) => ({ ...prev, [id]: 0 }))
      setKnowledgeState((prev) => ({ ...prev, [id]: [] }))
      setCases((prev) => ({ ...prev, [id]: [] }))
      setAudit((prev) => ({
        ...prev,
        [id]: [{ id: nextId('aud'), ts: stamp(), kind: 'created', text: `Project created and pointed at ${input.targetUrl}` }],
      }))
      return project
    },
    [nextId, stamp],
  )

  const getKnowledge = useCallback((projectId: string) => knowledge[projectId] ?? [], [knowledge])

  const setKnowledge = useCallback((projectId: string, items: KnowledgeItem[]) => {
    setKnowledgeState((prev) => ({ ...prev, [projectId]: items }))
  }, [])

  const setDiscoveryPhase = useCallback((projectId: string, phase: DiscoveryPhase) => {
    setDiscovery((prev) => ({ ...prev, [projectId]: phase }))
  }, [])

  const discoveryPhase = useCallback((projectId: string): DiscoveryPhase => discovery[projectId] ?? 'idle', [discovery])

  // Mark discovery running and seed the reviewable knowledge list. The screen
  // drives the streaming animation; this just provides the underlying data.
  const runDiscovery = useCallback(
    (projectId: string) => {
      setDiscovery((prev) => ({ ...prev, [projectId]: 'running' }))
      setKnowledgeState((prev) => ({ ...prev, [projectId]: seedKnowledge() }))
    },
    [],
  )

  const getCases = useCallback((projectId: string) => cases[projectId] ?? [], [cases])

  const planPhase = useCallback((projectId: string): PlanPhase => plan[projectId] ?? 'none', [plan])

  const addAudit = useCallback(
    (projectId: string, event: Omit<AuditEvent, 'id' | 'ts'>) => {
      setAudit((prev) => ({
        ...prev,
        [projectId]: [...(prev[projectId] ?? []), { ...event, id: nextId('aud'), ts: stamp() }],
      }))
    },
    [nextId, stamp],
  )

  const runNumber = useCallback((projectId: string): number => runNumbers[projectId] ?? 0, [runNumbers])

  // Open a new run boundary. Bumps the counter and writes a 'ran' boundary event
  // tagged with the new run number, so the audit trail can tell re-runs apart.
  // Does NOT clear verdicts/screenshots — those persist until each requeued case
  // re-resolves, so the Report doesn't blank out mid-rerun. (P1-2)
  const beginRun = useCallback(
    (projectId: string, queuedCount: number): number => {
      const next = (runNumbers[projectId] ?? 0) + 1
      setRunNumbers((prev) => ({ ...prev, [projectId]: next }))
      addAudit(projectId, {
        kind: 'ran',
        text: `Run #${next} started — ${queuedCount} AI ${queuedCount === 1 ? 'case' : 'cases'} dispatched`,
      })
      return next
    },
    [runNumbers, addAudit],
  )

  // Patch a project's editable fields in place. Audited with the dedicated
  // 'updated' kind (correct icon/semantics) rather than reusing 'created'. (P2-12)
  const updateProject = useCallback(
    (projectId: string, fields: { name?: string; targetUrl?: string }) => {
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, ...fields } : p)))
      addAudit(projectId, { kind: 'updated', text: 'Project updated' })
    },
    [addAudit],
  )

  // Remove a project and every record keyed by its id. No audit — the trail is
  // gone along with the project.
  const deleteProject = useCallback((projectId: string) => {
    const drop = <T,>(map: Record<string, T>) => {
      const rest = { ...map }
      delete rest[projectId]
      return rest
    }
    setProjects((prev) => prev.filter((p) => p.id !== projectId))
    setKnowledgeState(drop)
    setCases(drop)
    setAudit(drop)
    setDiscovery(drop)
    setPlan(drop)
    setRunNumbers(drop)
  }, [])

  // Reset a project's learning so the user can re-run discovery from scratch:
  // clear knowledge + cases and rewind the discovery/plan phases. The caller
  // navigates to /p/:id/setup to drive a fresh run.
  const restartDiscovery = useCallback(
    (projectId: string) => {
      setKnowledgeState((prev) => ({ ...prev, [projectId]: [] }))
      setCases((prev) => ({ ...prev, [projectId]: [] }))
      setDiscovery((prev) => ({ ...prev, [projectId]: 'idle' }))
      setPlan((prev) => ({ ...prev, [projectId]: 'none' }))
      setRunNumbers((prev) => ({ ...prev, [projectId]: 0 }))
      // Clear the stale run summary so the home card stops advertising the old
      // run after a restart. deriveCounts now sees an empty board AND an empty
      // lastRun, so the card reads "No runs yet". (P1-7)
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, lastRun: 'No runs yet' } : p)))
      addAudit(projectId, { kind: 'created', text: 'Discovery restarted — re-learning the app' })
    },
    [addAudit],
  )

  // Build a fresh board from the included knowledge. Mirrors what real plan
  // generation would return: AI cases queued, human cases manual, no verdicts yet.
  const generatePlan = useCallback(
    (projectId: string) => {
      setPlan((prev) => ({ ...prev, [projectId]: 'generating' }))
      const included = (knowledge[projectId] ?? []).filter((k) => k.included)
      const template = seedCases()
      // Keep each case's authored verdict payload (confidence/reasons/screenshot)
      // in the data, but start AI cases at "queued". The UI only surfaces a verdict
      // once a case reaches a terminal status, so the run reveals it step by step.
      const built: TestCase[] = template.map((c) => ({
        ...c,
        projectId,
        status: c.assignee.type === 'human' ? 'manual' : 'queued',
      }))
      setCases((prev) => ({ ...prev, [projectId]: built }))
      setPlan((prev) => ({ ...prev, [projectId]: 'ready' }))
      addAudit(projectId, {
        kind: 'generated',
        text: `Test plan generated — ${built.length} cases from ${included.length} features (Rubric A avg 86)`,
      })
    },
    [knowledge, addAudit],
  )

  const updateCase = useCallback((projectId: string, caseId: string, patch: Partial<TestCase>) => {
    setCases((prev) => ({
      ...prev,
      [projectId]: (prev[projectId] ?? []).map((c) => (c.id === caseId ? { ...c, ...patch } : c)),
    }))
  }, [])

  const reassign = useCallback(
    (projectId: string, caseId: string, assignee: Assignee) => {
      setCases((prev) => ({
        ...prev,
        [projectId]: (prev[projectId] ?? []).map((c) => {
          if (c.id !== caseId) return c
          const status: CaseStatus = assignee.type === 'human' ? 'manual' : 'queued'
          // Reset the verdict state on reassignment. Clear `unverified` too — the
          // engine re-marks an AI case on its next run, and a human verdict must
          // never inherit a stale unverified flag.
          return { ...c, assignee, status, confidence: undefined, reasons: [], unverified: undefined }
        }),
      }))
      addAudit(projectId, { kind: 'assigned', caseId, text: `${caseId} assigned to ${assignee.name} (${assignee.type === 'ai' ? 'AI agent' : 'human'})` })
    },
    [addAudit],
  )

  // Add a brand-new case to a project's board. AI cases start queued (ready to
  // run), human cases start manual. Mirrors a single row of generatePlan's output.
  const createCase = useCallback(
    (
      projectId: string,
      input: { title: string; steps: string[]; acceptance: string[]; priority: Priority; assignee: Assignee },
    ): TestCase => {
      const existing = casesRef.current[projectId] ?? []
      const id = nextCaseId(existing)
      const isHuman = input.assignee.type === 'human'
      const newCase: TestCase = {
        id,
        projectId,
        title: input.title,
        steps: input.steps,
        acceptance: input.acceptance,
        priority: input.priority,
        assignee: input.assignee,
        status: isHuman ? 'manual' : 'queued',
        reasons: [],
        // No pre-baked verdict. A freshly authored AI case carries NO
        // expectedOutcome (so the run engine — which keys on
        // `expectedOutcome === undefined` — produces an honest UNVERIFIED result
        // instead of a guaranteed green) and no confidence/screenshot. It's
        // flagged `unverified` up front so the board never paints it green before
        // a real verdict is earned. Human cases resolve via the manual path and
        // are not marked unverified. (P0-4, coordinated with run-engine + Board)
        ...(isHuman ? {} : { unverified: true as const }),
      }
      setCases((prev) => ({ ...prev, [projectId]: [...(prev[projectId] ?? []), newCase] }))
      addAudit(projectId, { kind: 'generated', caseId: id, text: `Added test case ${id} — "${input.title}"` })
      return newCase
    },
    [addAudit],
  )

  // Edit a case's definition in place. Reassigning across types resets the row
  // exactly like reassign() (status + cleared verdict) so the board stays honest.
  const updateCaseFields = useCallback(
    (
      projectId: string,
      caseId: string,
      fields: Partial<Pick<TestCase, 'title' | 'steps' | 'acceptance' | 'priority' | 'assignee'>>,
    ) => {
      let assigneeChanged = false
      setCases((prev) => ({
        ...prev,
        [projectId]: (prev[projectId] ?? []).map((c) => {
          if (c.id !== caseId) return c
          const next: TestCase = { ...c, ...fields }
          if (fields.assignee && fields.assignee.type !== c.assignee.type) {
            assigneeChanged = true
            next.status = fields.assignee.type === 'human' ? 'manual' : 'queued'
            next.confidence = undefined
            next.reasons = []
            // Same reset as reassign(): drop a stale unverified marker so the
            // re-typed case earns a fresh honest verdict.
            next.unverified = undefined
          }
          return next
        }),
      }))
      if (assigneeChanged && fields.assignee) {
        addAudit(projectId, {
          kind: 'assigned',
          caseId,
          text: `${caseId} assigned to ${fields.assignee.name} (${fields.assignee.type === 'ai' ? 'AI agent' : 'human'})`,
        })
      } else {
        addAudit(projectId, { kind: 'generated', caseId, text: `Edited test case ${caseId}` })
      }
    },
    [addAudit],
  )

  const deleteCase = useCallback(
    (projectId: string, caseId: string) => {
      setCases((prev) => ({
        ...prev,
        [projectId]: (prev[projectId] ?? []).filter((c) => c.id !== caseId),
      }))
      addAudit(projectId, { kind: 'generated', caseId, text: `Removed test case ${caseId}` })
    },
    [addAudit],
  )

  const getAudit = useCallback((projectId: string) => audit[projectId] ?? [], [audit])

  const value = useMemo<StoreValue>(
    () => ({
      projects,
      getProject,
      createProject,
      updateProject,
      deleteProject,
      restartDiscovery,
      getKnowledge,
      setKnowledge,
      runDiscovery,
      discoveryPhase,
      setDiscoveryPhase,
      getCases,
      generatePlan,
      planPhase,
      updateCase,
      reassign,
      createCase,
      updateCaseFields,
      deleteCase,
      getAudit,
      addAudit,
      runNumber,
      beginRun,
    }),
    [
      projects,
      getProject,
      createProject,
      updateProject,
      deleteProject,
      restartDiscovery,
      getKnowledge,
      setKnowledge,
      runDiscovery,
      discoveryPhase,
      setDiscoveryPhase,
      getCases,
      generatePlan,
      planPhase,
      updateCase,
      reassign,
      createCase,
      updateCaseFields,
      deleteCase,
      getAudit,
      addAudit,
      runNumber,
      beginRun,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
