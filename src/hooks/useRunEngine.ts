// The faked run engine. Sequences AI cases and EMITS a live stream of events —
// status, per-action ticks, simulated frames, confidence, narration, and the
// escalation beat — instead of only flipping a final status. The board reads
// status from the store (kept in sync here); the Live Run Theater reads the
// richer live state. This mirrors the real architecture (TestRunAgent DO →
// WebSocket event stream), so swapping mock → real touches only this file.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentAction, AgentActionKind, CaseStatus, TestCase } from '@/mock/data'
import { useStore } from '@/lib/store'

type Outcome = 'pass' | 'fail' | 'needs_human'

export interface CaseLive {
  caseId: string
  status: CaseStatus
  actions: AgentAction[] // emitted so far
  confidence: number
  narration: string
  url: string
  frameKey: number // increments per action to drive frame cross-fade
  held: boolean // the dramatic pause before an escalation
}

export interface RunLive {
  active: boolean
  finished: boolean
  activeCaseId: string | null
  order: string[] // case ids in run order
  cases: Record<string, CaseLive>
}

const STEP_MS = 950
const HOLD_MS = 900
const CASE_GAP_MS = 600

const emptyRun: RunLive = { active: false, finished: false, activeCaseId: null, order: [], cases: {} }

// Map a case's steps into concrete browser actions when it has no authored log.
function synthesize(c: TestCase): AgentAction[] {
  if (c.actions && c.actions.length) return c.actions
  return c.steps.map((s, i) => {
    const lower = s.toLowerCase()
    let kind: AgentActionKind = 'assert'
    if (/^(navigate|go to|open)/.test(lower)) kind = 'navigate'
    else if (/^(click|tap|apply|add)/.test(lower)) kind = 'click'
    else if (/^(enter|type|fill)/.test(lower)) kind = 'type'
    return { kind, detail: s, at: i + 1 }
  })
}

function narrate(a: AgentAction): string {
  switch (a.kind) {
    case 'navigate': return `Navigating — ${a.detail}`
    case 'click': return `Clicking ${a.detail}`
    case 'type': return `Typing ${a.detail}`
    case 'assert': return `Checking: ${a.detail}`
    case 'screenshot': return 'Capturing evidence…'
    case 'escalate': return 'Confidence too low — relaying to a human.'
  }
}

// Confidence per step: ease from 0.9 toward the case's final value so a pass
// stays high and the escalation visibly drops.
function confidenceAt(i: number, n: number, target: number): number {
  if (n <= 1) return target
  return Number((0.9 + (target - 0.9) * (i / (n - 1))).toFixed(2))
}

function hostPath(targetUrl: string, detail: string): string {
  const host = targetUrl.replace(/^https?:\/\//, '')
  const m = detail.match(/\/[\w\-/?=&.]+/)
  return m ? host + m[0] : host
}

export function useRunEngine(projectId: string, targetUrl: string) {
  const { getCases, updateCase, addAudit } = useStore()
  const [run, setRun] = useState<RunLive>(emptyRun)
  const timers = useRef<number[]>([])

  // Latest cases, readable inside scheduled timers without a stale closure.
  const liveCases = getCases(projectId)
  const casesRef = useRef(liveCases)
  useEffect(() => {
    casesRef.current = liveCases
  })

  const clear = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }, [])
  useEffect(() => clear, [clear])

  const at = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])

  const patch = useCallback((caseId: string, p: Partial<CaseLive>) => {
    setRun((r) => (r.cases[caseId] ? { ...r, cases: { ...r.cases, [caseId]: { ...r.cases[caseId], ...p } } } : r))
  }, [])

  const start = useCallback(() => {
    const queued = casesRef.current.filter((c) => c.assignee.type === 'ai' && c.status === 'queued')
    if (queued.length === 0 || run.active) return

    const host = targetUrl.replace(/^https?:\/\//, '')
    const cases: Record<string, CaseLive> = {}
    for (const c of queued) {
      cases[c.id] = { caseId: c.id, status: 'queued', actions: [], confidence: 0.9, narration: 'Queued', url: host, frameKey: 0, held: false }
    }
    setRun({ active: true, finished: false, activeCaseId: null, order: queued.map((c) => c.id), cases })
    addAudit(projectId, { kind: 'ran', text: `Run started — ${queued.length} AI cases dispatched` })

    let t = 400
    for (const c of queued) {
      // Stream the steps; the engine appends its own terminal 'escalate' below,
      // so drop any authored one to avoid a duplicate log row.
      const acts = synthesize(c).filter((a) => a.kind !== 'escalate')
      const outcome = (c.expectedOutcome ?? 'pass') as Outcome
      const target = c.confidence ?? (outcome === 'needs_human' ? 0.42 : outcome === 'fail' ? 0.88 : 0.95)

      // running — guard against a mid-run reassign
      at(t, () => {
        const cur = casesRef.current.find((x) => x.id === c.id)
        if (!cur || cur.assignee.type !== 'ai' || cur.status !== 'queued') return
        updateCase(projectId, c.id, { status: 'running' as CaseStatus })
        addAudit(projectId, { kind: 'ran', caseId: c.id, text: `${cur.assignee.name} is running ${c.id}` })
        setRun((r) => ({ ...r, activeCaseId: c.id, cases: { ...r.cases, [c.id]: { ...r.cases[c.id], status: 'running', narration: 'Starting…' } } }))
      })
      t += STEP_MS

      // per-action stream (urls precomputed at schedule time)
      let curUrl = host
      acts.forEach((a, i) => {
        if (a.kind === 'navigate') curUrl = hostPath(targetUrl, a.detail)
        const frameUrl = curUrl
        const conf = confidenceAt(i, acts.length, target)
        const line = narrate(a)
        at(t, () => patch(c.id, { actions: acts.slice(0, i + 1), narration: line, confidence: conf, url: frameUrl, frameKey: i + 1 }))
        t += STEP_MS
      })

      // verdict / escalation
      if (outcome === 'needs_human') {
        at(t, () => patch(c.id, { held: true, narration: 'Hmm — that confirmation just says “Done.” Is that clear enough? That’s a brand call.' }))
        t += HOLD_MS
        at(t, () => {
          const cur = casesRef.current.find((x) => x.id === c.id)
          if (!cur || cur.assignee.type !== 'ai' || cur.status !== 'running') return
          const escAction: AgentAction = { kind: 'escalate', detail: 'Confidence 0.42 < 0.8 → relay to a human', at: acts.length + 1 }
          updateCase(projectId, c.id, { status: 'needs_human' as CaseStatus, actions: [...acts, escAction] })
          addAudit(projectId, { kind: 'escalated', caseId: c.id, text: `${c.id} escalated to a human — judgment call (confidence ${target})` })
          patch(c.id, { status: 'needs_human', held: false, confidence: target, actions: [...acts, escAction], narration: 'Relayed to a human.' })
        })
      } else {
        at(t, () => {
          const cur = casesRef.current.find((x) => x.id === c.id)
          if (!cur || cur.assignee.type !== 'ai' || cur.status !== 'running') return
          updateCase(projectId, c.id, { status: outcome as CaseStatus, actions: acts })
          addAudit(projectId, { kind: outcome === 'pass' ? 'passed' : 'failed', caseId: c.id, text: `${c.id} ${outcome === 'pass' ? 'passed' : 'failed'} (confidence ${target})` })
          patch(c.id, { status: outcome, confidence: target, narration: outcome === 'pass' ? 'Passed.' : 'Failed — recorded with evidence.' })
        })
      }
      t += STEP_MS + CASE_GAP_MS
    }

    at(t, () => setRun((r) => ({ ...r, active: false, finished: true, activeCaseId: null })))
  }, [run.active, targetUrl, projectId, addAudit, updateCase, at, patch])

  const reset = useCallback(() => {
    clear()
    setRun(emptyRun)
  }, [clear])

  return { run, start, reset, isRunning: run.active }
}
