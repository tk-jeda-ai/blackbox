// ─────────────────────────────────────────────────────────────────────────────
// Store — the single data-access layer for the whole app.
//
// Every screen reads/writes data ONLY through this context. Today the bodies are
// in-memory (seeded from src/mock/data.ts). To ship for real, replace the method
// bodies with fetch()/WebSocket calls — component code and types do not change.
// ─────────────────────────────────────────────────────────────────────────────

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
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

  getAudit: (projectId: string) => AuditEvent[]
  addAudit: (projectId: string, event: Omit<AuditEvent, 'id' | 'ts'>) => void
}

const StoreContext = createContext<StoreValue | null>(null)

// Monotonic id helper — avoids Date.now()/Math.random for deterministic ids.
function makeIdFactory() {
  let n = 0
  return (prefix: string) => `${prefix}-${++n}`
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const nextId = useRef(makeIdFactory()).current

  const [projects, setProjects] = useState<Project[]>(() => seedProjects())
  const [knowledge, setKnowledgeState] = useState<Record<string, KnowledgeItem[]>>(() => ({
    [seededProjectId]: seedKnowledge(),
  }))
  const [cases, setCases] = useState<Record<string, TestCase[]>>(() => ({
    [seededProjectId]: seedCases(),
  }))
  const [audit, setAudit] = useState<Record<string, AuditEvent[]>>(() => ({
    [seededProjectId]: seedAudit(),
  }))
  const [discovery, setDiscovery] = useState<Record<string, DiscoveryPhase>>(() => ({
    [seededProjectId]: 'done',
  }))
  const [plan, setPlan] = useState<Record<string, PlanPhase>>(() => ({
    [seededProjectId]: 'ready',
  }))

  // Clock for audit timestamps; advances per event so the trail stays ordered
  // without Date.now() (which is unavailable in this environment's tooling).
  const clock = useRef(new Date('2026-06-13T10:00:00Z').getTime())
  const stamp = useCallback(() => {
    clock.current += 37_000
    return new Date(clock.current).toISOString()
  }, [])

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
          return { ...c, assignee, status, confidence: undefined, reasons: [] }
        }),
      }))
      addAudit(projectId, { kind: 'assigned', caseId, text: `${caseId} assigned to ${assignee.name} (${assignee.type === 'ai' ? 'AI agent' : 'human'})` })
    },
    [addAudit],
  )

  const getAudit = useCallback((projectId: string) => audit[projectId] ?? [], [audit])

  const value = useMemo<StoreValue>(
    () => ({
      projects,
      getProject,
      createProject,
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
      getAudit,
      addAudit,
    }),
    [
      projects,
      getProject,
      createProject,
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
      getAudit,
      addAudit,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used within StoreProvider')
  return ctx
}
