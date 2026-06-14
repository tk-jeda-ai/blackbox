// The faked run engine. Sequences AI cases and EMITS a live stream of events —
// status, per-action ticks, simulated frames, confidence, narration, and the
// escalation beat — instead of only flipping a final status. The board reads
// status from the store (kept in sync here); the Live Run Theater reads the
// richer live state. This mirrors the real architecture (TestRunAgent DO →
// WebSocket event stream), so swapping mock → real touches only this file.
//
// IN-RUN HUMAN-IN-THE-LOOP: cases are processed SEQUENTIALLY, one at a time,
// with the ability to PAUSE. When the scheduler reaches a case whose
// expectedOutcome === 'needs_human', it streams the steps as usual but then
// STOPS at the decision point — setting `awaiting: { question }` and waiting for
// the user, instead of auto-escalating. The user answers via `respond()`, which
// resolves the case and RESUMES the queue. In the real backend this faked pause
// maps to a TestRunAgent DO emitting an `await_input` event and the client
// sending back a `respond` command.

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
  /**
   * Set when the agent has paused mid-run on a judgment call and is waiting for a
   * human's decision. The Theater surfaces this question + a pass/fail control.
   * Maps to a real backend `await_input` event.
   */
  awaiting?: { question: string }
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

// Pull the most subjective acceptance criterion to phrase the pause question, so
// it reads as a real judgment call rather than a canned line.
function subjectiveCriterion(c: TestCase): string {
  const subjective = c.acceptance.find((a) => /clear|friendly|brand|consistent|on-brand|voice|tone/i.test(a))
  return (subjective ?? c.acceptance[c.acceptance.length - 1] ?? c.title).replace(/\.$/, '')
}

// The human-facing question shown when the agent pauses. The newsletter case
// gets the authored line; everything else derives a generic, on-voice prompt.
function pauseQuestion(c: TestCase, agent: string): string {
  if (/newsletter/i.test(c.title)) {
    return 'The newsletter confirmation just shows "Done." — is that clear and on-brand enough to pass?'
  }
  return `${agent} isn't sure this meets "${subjectiveCriterion(c)}". Should it pass?`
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

  // The sequential cursor: the run order and an index into it. `resumeRef` holds
  // the continuation to invoke once a paused case is answered. Refs (not state)
  // so the scheduler reads the live values inside timers without re-closing.
  const orderRef = useRef<string[]>([])
  const indexRef = useRef(0)
  const resumeRef = useRef<(() => void) | null>(null)

  const clear = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }, [])

  // On unmount, cancel pending timers so we don't fire into a dead component —
  // but DON'T leave any case stranded as 'running'. The board persists case
  // status in the store, so a case mid-run when the Theater closes (and this hook
  // tears down) would otherwise stay 'running' forever and be un-rerunnable. The
  // mount-time reconcile below resets such strays back to 'queued'. We keep the
  // cleanup minimal (just `clear`) and rely on reconcile-on-mount for recovery.
  useEffect(() => clear, [clear])

  // RECONCILE on mount: a previous engine instance may have been torn down with a
  // case left 'running' (or paused/awaiting) in the store. Those are not actually
  // executing anymore, so flip them back to 'queued' so the next run can pick them
  // up. We touch only AI cases (human/manual cases never enter the run loop).
  const didReconcile = useRef(false)
  useEffect(() => {
    if (didReconcile.current) return
    didReconcile.current = true
    for (const c of casesRef.current) {
      if (c.assignee.type === 'ai' && c.status === 'running') {
        updateCase(projectId, c.id, { status: 'queued', confidence: undefined, reasons: [] })
        addAudit(projectId, { kind: 'ran', caseId: c.id, text: `${c.id} re-queued — a run was interrupted` })
      }
    }
    // Run once on mount; casesRef is a stable ref read for the latest snapshot.
  }, [projectId, updateCase, addAudit])

  const at = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])

  const patch = useCallback((caseId: string, p: Partial<CaseLive>) => {
    setRun((r) => (r.cases[caseId] ? { ...r, cases: { ...r.cases, [caseId]: { ...r.cases[caseId], ...p } } } : r))
  }, [])

  // Finish the whole run: flip active→false, finished→true.
  const finish = useCallback(() => {
    setRun((r) => ({ ...r, active: false, finished: true, activeCaseId: null }))
  }, [])

  // ── Sequential scheduler ─────────────────────────────────────────────────────
  // Runs one case, then schedules the next. A needs_human case stops the chain at
  // its decision point (awaiting the human) instead of calling runNext().
  //
  // Self-references (skip-ahead, chain-on, resume) go through `runCaseAtRef` so
  // the recursion never reads the `runCaseAt` const before it's initialized —
  // keeping eslint's hooks/immutability rule satisfied while staying stable.
  const runCaseAtRef = useRef<(index: number) => void>(() => {})
  const runCaseAt = useCallback(
    (index: number) => {
      const order = orderRef.current
      if (index >= order.length) {
        finish()
        return
      }
      indexRef.current = index
      const caseId = order[index]
      const cur = casesRef.current.find((x) => x.id === caseId)

      // Guard against a mid-run reassign (or a vanished case): skip to the next.
      if (!cur || cur.assignee.type !== 'ai' || cur.status !== 'queued') {
        runCaseAtRef.current(index + 1)
        return
      }

      const agent = cur.assignee.name
      // Stream the steps; drop any authored 'escalate' — in HITL the pause is
      // driven by `awaiting`, not a logged escalate action.
      const acts = synthesize(cur).filter((a) => a.kind !== 'escalate')
      // A freshly-created case has no authored mock verdict. We must NOT silently
      // paint it green — the mock has nothing to assert against. Resolve it to an
      // honest 'unverified' state (bucketed under Needs human) instead of 'pass'.
      const hasAuthoredOutcome = cur.expectedOutcome !== undefined
      const outcome = (cur.expectedOutcome ?? 'pass') as Outcome
      const target = cur.confidence ?? (outcome === 'needs_human' ? 0.42 : outcome === 'fail' ? 0.88 : 0.95)
      const host = targetUrl.replace(/^https?:\/\//, '')

      let t = 0

      // running
      at(t, () => {
        updateCase(projectId, caseId, { status: 'running' as CaseStatus })
        addAudit(projectId, { kind: 'ran', caseId, text: `${agent} is running ${caseId}` })
        setRun((r) =>
          r.cases[caseId]
            ? { ...r, activeCaseId: caseId, cases: { ...r.cases, [caseId]: { ...r.cases[caseId], status: 'running', narration: 'Starting…' } } }
            : r,
        )
      })
      t += STEP_MS

      // per-action stream (urls precomputed at schedule time). An unverified case
      // never earned a confidence, so its stream drifts to a neutral 0.5 rather
      // than climbing toward a fake-green 0.95.
      const streamTarget = hasAuthoredOutcome ? target : 0.5
      let curUrl = host
      acts.forEach((a, i) => {
        if (a.kind === 'navigate') curUrl = hostPath(targetUrl, a.detail)
        const frameUrl = curUrl
        const conf = confidenceAt(i, acts.length, streamTarget)
        const line = narrate(a)
        at(t, () => patch(caseId, { actions: acts.slice(0, i + 1), narration: line, confidence: conf, url: frameUrl, frameKey: i + 1 }))
        t += STEP_MS
      })

      // No authored verdict → resolve as an HONEST unverified result. The mock has
      // nothing to assert against, so it routes to Needs human (never a fake pass),
      // with no confidence and a clear "no verdict earned" reason. We do not pause
      // for input — there's no judgment question, just an absent verdict.
      if (!hasAuthoredOutcome) {
        at(t, () => {
          const now = casesRef.current.find((x) => x.id === caseId)
          if (!now || now.assignee.type !== 'ai' || now.status !== 'running') {
            runCaseAtRef.current(index + 1)
            return
          }
          updateCase(projectId, caseId, {
            status: 'needs_human' as CaseStatus,
            actions: acts,
            confidence: undefined,
            unverified: true,
            escalationReason: 'low_confidence',
            reasons: ['Mock run — no verdict earned', 'No authored expected outcome to assert against'],
          })
          addAudit(projectId, { kind: 'escalated', caseId, text: `${caseId} ran but earned no verdict — flagged for a human (mock run)` })
          // The live `confidence` field is a number; keep the neutral stream value
          // (the absent/honest verdict lives in the store as confidence: undefined).
          patch(caseId, { status: 'needs_human', confidence: streamTarget, narration: 'Ran, but earned no verdict — flagging for a human.' })
        })
        t += STEP_MS + CASE_GAP_MS
        at(t, () => runCaseAtRef.current(index + 1))
        return
      }

      // verdict / pause / escalation
      if (outcome === 'needs_human') {
        // PAUSE: reach the decision point and wait for a human. We do NOT
        // auto-resolve and do NOT start the next case. The question is surfaced
        // both as the live narration and the structured `awaiting` payload.
        const question = pauseQuestion(cur, agent)
        at(t, () => patch(caseId, { held: true, narration: 'Hmm — this is a judgment call. Asking a human…' }))
        t += HOLD_MS
        at(t, () => {
          const now = casesRef.current.find((x) => x.id === caseId)
          if (!now || now.assignee.type !== 'ai' || now.status !== 'running') {
            // Reassigned out from under us mid-pause — skip ahead.
            runCaseAtRef.current(index + 1)
            return
          }
          addAudit(projectId, { kind: 'escalated', caseId, text: `${caseId} paused for a human — judgment call (confidence ${target})` })
          // Keep the case 'running' on the board (it isn't done) but mark it awaiting.
          patch(caseId, { status: 'running', held: false, confidence: target, awaiting: { question }, narration: question })
          setRun((r) => ({ ...r, activeCaseId: caseId }))

          // Stash the continuation: once answered, resolve to the human's verdict
          // and resume the queue at the next case.
          resumeRef.current = () => {
            resumeRef.current = null
            const gapTimer = window.setTimeout(() => runCaseAtRef.current(index + 1), CASE_GAP_MS)
            timers.current.push(gapTimer)
          }
        })
        // Do NOT schedule the next case — the chain stops here until respond().
        return
      }

      // pass / fail — auto-resolve on timer exactly as before, then chain on.
      at(t, () => {
        const now = casesRef.current.find((x) => x.id === caseId)
        if (!now || now.assignee.type !== 'ai' || now.status !== 'running') {
          runCaseAtRef.current(index + 1)
          return
        }
        updateCase(projectId, caseId, { status: outcome as CaseStatus, actions: acts })
        addAudit(projectId, { kind: outcome === 'pass' ? 'passed' : 'failed', caseId, text: `${caseId} ${outcome === 'pass' ? 'passed' : 'failed'} (confidence ${target})` })
        patch(caseId, { status: outcome, confidence: target, narration: outcome === 'pass' ? 'Passed.' : 'Failed — recorded with evidence.' })
      })
      t += STEP_MS + CASE_GAP_MS

      // chain to the next case
      at(t, () => runCaseAtRef.current(index + 1))
    },
    [targetUrl, projectId, addAudit, updateCase, at, patch, finish],
  )

  // Keep the ref pointing at the latest scheduler so recursive/deferred calls
  // (skip-ahead, chain-on, resume timers) always invoke the current closure.
  useEffect(() => {
    runCaseAtRef.current = runCaseAt
  }, [runCaseAt])

  const start = useCallback(() => {
    const queued = casesRef.current.filter((c) => c.assignee.type === 'ai' && c.status === 'queued')
    if (queued.length === 0 || run.active) return

    const host = targetUrl.replace(/^https?:\/\//, '')
    const order = queued.map((c) => c.id)
    const cases: Record<string, CaseLive> = {}
    for (const c of queued) {
      cases[c.id] = { caseId: c.id, status: 'queued', actions: [], confidence: 0.9, narration: 'Queued', url: host, frameKey: 0, held: false }
    }
    orderRef.current = order
    indexRef.current = 0
    resumeRef.current = null
    setRun({ active: true, finished: false, activeCaseId: null, order, cases })
    addAudit(projectId, { kind: 'ran', text: `Run started — ${queued.length} AI cases dispatched` })

    // Kick off the sequential chain after the same opening beat as before.
    at(400, () => runCaseAt(0))
  }, [run.active, targetUrl, projectId, addAudit, at, runCaseAt])

  // ── Human responds to a paused case ──────────────────────────────────────────
  // Clears `awaiting`, resolves the case to the human's decision, audits it, and
  // RESUMES the queue. Maps to the client sending a `respond` command to the DO.
  const respond = useCallback(
    (caseId: string, decision: 'pass' | 'fail', message: string) => {
      // Re-read the LIVE case. If it is no longer an AI case actively paused for
      // input (e.g. reassigned out from under us mid-pause), BAIL: don't stamp a
      // verdict onto a case that left our lane. Mirror the auto-verdict guard —
      // clear the pause locally, audit the abandonment, and advance the queue.
      const cur = casesRef.current.find((x) => x.id === caseId)
      const stillOurs = cur && cur.assignee.type === 'ai' && (cur.status === 'running' || cur.status === 'needs_human')
      if (!stillOurs) {
        patch(caseId, { awaiting: undefined, held: false })
        addAudit(projectId, { kind: 'ran', caseId, text: `${caseId} left the agent's queue before it was answered — skipping ahead` })
        resumeRef.current?.()
        return
      }

      // PRESERVE the agent's own confidence. The agent escalated at ~0.42; a human
      // resolving it does NOT make the verdict "Agent @100%". We keep the agent's
      // confidence as the case confidence and record the human as the verdict
      // SOURCE (resolvedBy) so the board/report can read "Resolved by human".
      const agentConf = cur.confidence ?? 0.42
      const confPct = Math.round(agentConf * 100)
      const escalate = cur.reasons?.find((r) => /confiden|subjective|brand|judgment/i.test(r))
      const reasons = [
        `Resolved by a human (agent was @${confPct}%, declined to guess)`,
        ...(message ? ['Note: ' + message] : []),
        ...(escalate ? [escalate] : []),
      ]

      updateCase(projectId, caseId, {
        status: decision as CaseStatus,
        // Keep the agent's confidence — do NOT claim a 100% AI verdict.
        confidence: agentConf,
        agentConfidence: agentConf,
        resolvedBy: 'human',
        unverified: false,
        reasons,
      })
      addAudit(projectId, {
        kind: 'resolved',
        caseId,
        text: `${caseId} resolved live by a human as ${decision}${message ? ' — "' + message + '"' : ''} (agent was @${confPct}%)`,
      })
      patch(caseId, {
        status: decision,
        // The live rail mirrors the agent's confidence, not a fabricated 100%.
        confidence: agentConf,
        awaiting: undefined,
        held: false,
        narration: decision === 'pass' ? 'Human marked it a pass. Continuing the run…' : 'Human marked it a fail. Continuing the run…',
      })

      // Resume the queue on the same cadence (no-op if it was reset out from under us).
      resumeRef.current?.()
    },
    [projectId, updateCase, addAudit, patch],
  )

  const reset = useCallback(() => {
    clear()
    orderRef.current = []
    indexRef.current = 0
    resumeRef.current = null
    setRun(emptyRun)
  }, [clear])

  // ── Abort the in-flight run (P2-2) ───────────────────────────────────────────
  // Cancels all pending timers and flips any AI case the engine left mid-flight
  // (the active 'running' case, including one paused/awaiting input) back to
  // 'queued' so it is cleanly re-runnable. Unlike reset(), abort() is the
  // user-facing "stop the run" control and leaves the board in a consistent,
  // honest state — never a case stuck 'running' with no engine behind it.
  const abort = useCallback(() => {
    clear()
    resumeRef.current = null
    for (const c of casesRef.current) {
      if (c.assignee.type === 'ai' && c.status === 'running') {
        updateCase(projectId, c.id, { status: 'queued', confidence: undefined, reasons: [] })
        addAudit(projectId, { kind: 'ran', caseId: c.id, text: `${c.id} run aborted — re-queued` })
      }
    }
    orderRef.current = []
    indexRef.current = 0
    setRun((r) => ({ ...emptyRun, finished: r.order.length > 0 }))
  }, [clear, projectId, updateCase, addAudit])

  return { run, start, respond, reset, abort, isRunning: run.active }
}
