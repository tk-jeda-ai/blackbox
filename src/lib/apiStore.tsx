// ─────────────────────────────────────────────────────────────────────────────
// apiStore — the REAL store, backed by the Node backend (REST + WebSocket).
//
// Implements the SAME interface as the mock store (src/lib/store.tsx) so every
// screen and the run engine work unchanged. The mock store is synchronous and
// reactive; REST is async — so this keeps a reactive in-memory cache that the
// REST calls populate (lazily, on first access) and the mutators update
// optimistically while the network request settles in the background.
//
// Live run events arrive over the WebSocket (see useRunSocket); the Board may
// either drive the legacy run engine (which calls updateCase/addAudit here) or
// subscribe to a real run. Either way case state lands in this same cache, so the
// grid stays the single source of truth.
//
// createProject must return a Project synchronously (the setup screen navigates
// with the returned id). We mint a temporary id, insert optimistically, then
// reconcile to the server's real id via an alias map so later calls resolve.
// ─────────────────────────────────────────────────────────────────────────────

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { api } from './api/client'
import type {
  Project,
  TestCase,
  AuditEvent,
  KnowledgeItem,
  Assignee,
  CaseStatus,
} from '@shared/types'

// Re-export the phase types so storeSwitch (and any consumer) can stay agnostic.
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

// Client-minted temporary id for optimistic project creation.
let tmpCounter = 0
const tmpId = () => `tmp-${Date.now().toString(36)}-${++tmpCounter}`

export function ApiStoreProvider({ children }: { children: React.ReactNode }) {
  // ── Reactive caches (the grid reads these synchronously) ────────────────────
  const [projects, setProjects] = useState<Project[]>([])
  const [knowledge, setKnowledge_] = useState<Record<string, KnowledgeItem[]>>({})
  const [cases, setCases_] = useState<Record<string, TestCase[]>>({})
  const [audit, setAudit_] = useState<Record<string, AuditEvent[]>>({})
  const [discovery, setDiscovery] = useState<Record<string, DiscoveryPhase>>({})
  const [plan, setPlan] = useState<Record<string, PlanPhase>>({})

  // Maps a client temp id → server-assigned real id (and vice versa). All REST
  // calls resolve through this so optimistic ids keep working after reconcile.
  const aliasRef = useRef<Map<string, string>>(new Map())
  const resolveId = useCallback((id: string) => aliasRef.current.get(id) ?? id, [])

  // Tracks which projects we've already kicked off a lazy fetch for, to avoid
  // refetch loops when a render reads an as-yet-unloaded slice.
  const loadedKnowledge = useRef<Set<string>>(new Set())
  const loadedCases = useRef<Set<string>>(new Set())
  const loadedAudit = useRef<Set<string>>(new Set())

  // ── Initial load: hydrate the project list once on mount ────────────────────
  useEffect(() => {
    let alive = true
    api
      .listProjects()
      .then((list) => {
        if (!alive) return
        setProjects(list)
        // Seeded/known projects already have a board — assume discovery+plan done.
        setDiscovery((prev) => {
          const next = { ...prev }
          for (const p of list) if (next[p.id] === undefined) next[p.id] = p.seeded ? 'done' : 'idle'
          return next
        })
        setPlan((prev) => {
          const next = { ...prev }
          for (const p of list) if (next[p.id] === undefined) next[p.id] = p.seeded ? 'ready' : 'none'
          return next
        })
      })
      .catch((err) => console.error('[apiStore] listProjects failed', err))
    return () => {
      alive = false
    }
  }, [])

  // ── Projects ────────────────────────────────────────────────────────────────
  const getProject = useCallback(
    (id: string) => {
      const real = resolveId(id)
      return projects.find((p) => p.id === id || p.id === real)
    },
    [projects, resolveId],
  )

  const createProject = useCallback((input: NewProjectInput): Project => {
    const localId = tmpId()
    const optimistic: Project = {
      id: localId,
      name: input.name,
      targetUrl: input.targetUrl,
      createdAt: new Date().toISOString(),
      seeded: input.seeded,
      lastRun: 'No runs yet',
    }
    // Optimistic insert so the setup screen can navigate immediately.
    setProjects((prev) => [optimistic, ...prev])
    setDiscovery((prev) => ({ ...prev, [localId]: 'idle' }))
    setPlan((prev) => ({ ...prev, [localId]: 'none' }))
    setKnowledge_((prev) => ({ ...prev, [localId]: [] }))
    setCases_((prev) => ({ ...prev, [localId]: [] }))
    setAudit_((prev) => ({ ...prev, [localId]: [] }))

    api
      .createProject(input)
      .then((real) => {
        // Reconcile: alias temp→real, and merge the temp slices onto the real id.
        aliasRef.current.set(localId, real.id)
        aliasRef.current.set(real.id, real.id)
        setProjects((prev) => prev.map((p) => (p.id === localId ? real : p)))
        const remap = <T,>(setter: React.Dispatch<React.SetStateAction<Record<string, T>>>) =>
          setter((prev) => {
            if (!(localId in prev)) return prev
            const next = { ...prev }
            next[real.id] = next[localId]
            delete next[localId]
            return next
          })
        remap(setKnowledge_)
        remap(setCases_)
        remap(setAudit_)
        setDiscovery((prev) => {
          const next = { ...prev }
          if (localId in next) {
            next[real.id] = next[localId]
            delete next[localId]
          }
          return next
        })
        setPlan((prev) => {
          const next = { ...prev }
          if (localId in next) {
            next[real.id] = next[localId]
            delete next[localId]
          }
          return next
        })
        // Server seeds an audit row on create — pull the real one in.
        loadedAudit.current.add(real.id)
        api.getAudit(real.id).then((a) => setAudit_((prev) => ({ ...prev, [real.id]: a }))).catch(() => {})
      })
      .catch((err) => console.error('[apiStore] createProject failed', err))

    return optimistic
  }, [])

  // ── Knowledge ───────────────────────────────────────────────────────────────
  const getKnowledge = useCallback(
    (projectId: string): KnowledgeItem[] => {
      const real = resolveId(projectId)
      // Lazy-load on first read of an unfetched project.
      if (!loadedKnowledge.current.has(projectId) && !loadedKnowledge.current.has(real)) {
        loadedKnowledge.current.add(projectId)
        api
          .getKnowledge(real)
          .then((items) => setKnowledge_((prev) => ({ ...prev, [projectId]: items, [real]: items })))
          .catch(() => {})
      }
      return knowledge[projectId] ?? knowledge[real] ?? []
    },
    [knowledge, resolveId],
  )

  const setKnowledge = useCallback(
    (projectId: string, items: KnowledgeItem[]) => {
      const real = resolveId(projectId)
      setKnowledge_((prev) => ({ ...prev, [projectId]: items, [real]: items }))
      api.setKnowledge(real, items).catch((err) => console.error('[apiStore] setKnowledge failed', err))
    },
    [resolveId],
  )

  const discoveryPhase = useCallback(
    (projectId: string): DiscoveryPhase => discovery[projectId] ?? discovery[resolveId(projectId)] ?? 'idle',
    [discovery, resolveId],
  )

  const setDiscoveryPhase = useCallback((projectId: string, phase: DiscoveryPhase) => {
    setDiscovery((prev) => ({ ...prev, [projectId]: phase }))
  }, [])

  const runDiscovery = useCallback(
    (projectId: string) => {
      const real = resolveId(projectId)
      setDiscovery((prev) => ({ ...prev, [projectId]: 'running' }))
      loadedKnowledge.current.add(projectId)
      loadedKnowledge.current.add(real)
      api
        .discover(real)
        .then((items) => {
          setKnowledge_((prev) => ({ ...prev, [projectId]: items, [real]: items }))
          // Screen drives the streaming animation, then flips to 'review' itself;
          // we leave the phase at 'running' so its existing transition logic runs.
        })
        .catch((err) => {
          console.error('[apiStore] discover failed', err)
          setDiscovery((prev) => ({ ...prev, [projectId]: 'idle' }))
        })
    },
    [resolveId],
  )

  // ── Cases ───────────────────────────────────────────────────────────────────
  const getCases = useCallback(
    (projectId: string): TestCase[] => {
      const real = resolveId(projectId)
      if (!loadedCases.current.has(projectId) && !loadedCases.current.has(real)) {
        loadedCases.current.add(projectId)
        api
          .getCases(real)
          .then((cs) => setCases_((prev) => ({ ...prev, [projectId]: cs, [real]: cs })))
          .catch(() => {})
      }
      return cases[projectId] ?? cases[real] ?? []
    },
    [cases, resolveId],
  )

  const planPhase = useCallback(
    (projectId: string): PlanPhase => plan[projectId] ?? plan[resolveId(projectId)] ?? 'none',
    [plan, resolveId],
  )

  const generatePlan = useCallback(
    (projectId: string) => {
      const real = resolveId(projectId)
      setPlan((prev) => ({ ...prev, [projectId]: 'generating' }))
      loadedCases.current.add(projectId)
      loadedCases.current.add(real)
      api
        .generatePlan(real)
        .then((built) => {
          setCases_((prev) => ({ ...prev, [projectId]: built, [real]: built }))
          setPlan((prev) => ({ ...prev, [projectId]: 'ready', [real]: 'ready' }))
          // Refresh audit — the server logs the generation event.
          api.getAudit(real).then((a) => setAudit_((prev) => ({ ...prev, [projectId]: a, [real]: a }))).catch(() => {})
        })
        .catch((err) => {
          console.error('[apiStore] generatePlan failed', err)
          setPlan((prev) => ({ ...prev, [projectId]: 'none' }))
        })
    },
    [resolveId],
  )

  const updateCase = useCallback(
    (projectId: string, caseId: string, patch: Partial<TestCase>) => {
      const real = resolveId(projectId)
      // Optimistic local patch keeps the grid live (run engine relies on this).
      const apply = (arr: TestCase[] | undefined) =>
        (arr ?? []).map((c) => (c.id === caseId ? { ...c, ...patch } : c))
      setCases_((prev) => ({ ...prev, [projectId]: apply(prev[projectId]), [real]: apply(prev[real]) }))
      // Persist the durable fields. We don't round-trip transient run animation
      // states (queued/running) — only meaningful, persisted changes are PATCHed.
      const persistable: Partial<TestCase> = {}
      if (patch.status !== undefined && patch.status !== 'queued' && patch.status !== 'running')
        persistable.status = patch.status
      if (patch.confidence !== undefined) persistable.confidence = patch.confidence
      if (patch.reasons !== undefined) persistable.reasons = patch.reasons
      if (patch.screenshot !== undefined) persistable.screenshot = patch.screenshot
      if (patch.humanBrief !== undefined) persistable.humanBrief = patch.humanBrief
      if (patch.escalationReason !== undefined) persistable.escalationReason = patch.escalationReason
      if (patch.actions !== undefined) persistable.actions = patch.actions
      if (Object.keys(persistable).length > 0) {
        api.patchCase(caseId, persistable).catch((err) => console.error('[apiStore] patchCase failed', err))
      }
    },
    [resolveId],
  )

  const addAudit = useCallback(
    (projectId: string, event: Omit<AuditEvent, 'id' | 'ts'>) => {
      const real = resolveId(projectId)
      // Optimistic local audit entry (server is the source of truth for ids/ts;
      // most audit rows are written server-side as side effects of other calls,
      // so this mainly keeps the live trail flowing during a run animation).
      const row: AuditEvent = { ...event, id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ts: new Date().toISOString() }
      setAudit_((prev) => ({
        ...prev,
        [projectId]: [...(prev[projectId] ?? prev[real] ?? []), row],
        [real]: [...(prev[real] ?? prev[projectId] ?? []), row],
      }))
    },
    [resolveId],
  )

  const reassign = useCallback(
    (projectId: string, caseId: string, assignee: Assignee) => {
      const real = resolveId(projectId)
      const status: CaseStatus = assignee.type === 'human' ? 'manual' : 'queued'
      const apply = (arr: TestCase[] | undefined) =>
        (arr ?? []).map((c) =>
          c.id === caseId ? { ...c, assignee, status, confidence: undefined, reasons: [] } : c,
        )
      setCases_((prev) => ({ ...prev, [projectId]: apply(prev[projectId]), [real]: apply(prev[real]) }))
      api
        .assignCase(caseId, assignee)
        .then(() => {
          // Server writes the 'assigned' audit row — refresh the trail.
          api.getAudit(real).then((a) => setAudit_((prev) => ({ ...prev, [projectId]: a, [real]: a }))).catch(() => {})
        })
        .catch((err) => console.error('[apiStore] assignCase failed', err))
      addAudit(projectId, {
        kind: 'assigned',
        caseId,
        text: `${caseId} assigned to ${assignee.name} (${assignee.type === 'ai' ? 'AI agent' : 'human'})`,
      })
    },
    [resolveId, addAudit],
  )

  // ── Audit ───────────────────────────────────────────────────────────────────
  const getAudit = useCallback(
    (projectId: string): AuditEvent[] => {
      const real = resolveId(projectId)
      if (!loadedAudit.current.has(projectId) && !loadedAudit.current.has(real)) {
        loadedAudit.current.add(projectId)
        api
          .getAudit(real)
          .then((a) => setAudit_((prev) => ({ ...prev, [projectId]: a, [real]: a })))
          .catch(() => {})
      }
      return audit[projectId] ?? audit[real] ?? []
    },
    [audit, resolveId],
  )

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

export function useApiStore() {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useApiStore must be used within ApiStoreProvider')
  return ctx
}
