// ─────────────────────────────────────────────────────────────────────────────
// Run orchestrator — the generate→execute→adjudicate→escalate loop.
//
// startRun(runId):
//   1. Loads the run + its project's AI-assigned cases (board order).
//   2. Launches ONE headless Chromium for the whole run (a fresh page per case).
//   3. For each case, sequentially: mark running → drive up to 8 steps (capture
//      a JPEG frame + light DOM observation, ask opus.nextAction, execute via
//      Playwright role/text selectors, throttle frames ~1–2/s) → opus.adjudicate
//      → persist a result + broadcast the verdict + flip the case status.
//   4. ANY blocker / timeout / missing element ⇒ escalate, NEVER a guessed fail.
//   5. Closes the page per case and the browser in `finally`; on a launch failure
//      it degrades gracefully (broadcast run_lifecycle 'aborted').
//
// Persist-to-DB-THEN-broadcast everywhere, so a reconnecting client replaying
// from the DB snapshot + seq never sees an event the DB doesn't reflect.
//
// Live updates flow through the foundation hub (`broadcast`) which stamps the
// envelope + monotonic seq. The WS hooks below answer `hello` with a DB snapshot,
// replay missed events is best-effort (seq only), and `abort` cooperatively
// stops the active run.
//
// Escalation (rubric.md, Rubric B) is sacred — see opus.ts `sanitizeVerdict`.
// ─────────────────────────────────────────────────────────────────────────────

import { chromium, type Browser, type Page } from 'playwright'
import type { AgentAction, CaseStatus, ServerEvent } from '@shared/types.ts'
import { broadcast, currentSeq, primeSeq } from '../realtime/hub.ts'
import {
  setCommandHandler,
  setOnConnect,
  type WsConnection,
} from '../realtime/ws.ts'
import { sendTo } from '../realtime/hub.ts'
import * as store from './store.ts'
import * as driver from './driver.ts'
import { adjudicate, nextAction, type PlannedAction } from './opus.ts'

// ── Tunables ─────────────────────────────────────────────────────────────────

const MAX_STEPS = 8 // contract: ≤ ~8 steps per case
const FRAME_MIN_INTERVAL_MS = 500 // ≤ ~2 frames/sec
const STEP_PAUSE_MS = 350 // small pause so the live view is legible
const PER_CASE_BUDGET_MS = 90_000 // hard wall per case → blocker (escalate)

// ── Per-run live state (abort flag + chosen frame rate) ──────────────────────

interface RunState {
  runId: string
  projectId: string
  aborted: boolean
  /** client-requested frames/sec (0 disables frames). */
  frameHz: 0 | 1 | 2 | 4
  startedAt: number
}

const activeRuns = new Map<string, RunState>()

/** True if a run is currently executing (so routes can avoid double-starts). */
export function isRunActive(runId: string): boolean {
  return activeRuns.has(runId)
}

/** Cooperative abort — the loop checks this between steps/cases. */
export function abortRun(runId: string): void {
  const st = activeRuns.get(runId)
  if (st) st.aborted = true
}

// ── Frame throttling per run ─────────────────────────────────────────────────

const lastFrameAt = new Map<string, number>()

function frameAllowed(runId: string, hz: 0 | 1 | 2 | 4): boolean {
  if (hz === 0) return false
  const minInterval = Math.max(FRAME_MIN_INTERVAL_MS, Math.floor(1000 / hz))
  const now = Date.now()
  const last = lastFrameAt.get(runId) ?? 0
  if (now - last >= minInterval) {
    lastFrameAt.set(runId, now)
    return true
  }
  return false
}

// ── Broadcast helpers (persist already done by callers) ──────────────────────

function emitAndPersistSeq(
  runId: string,
  payload: Parameters<typeof broadcast>[1],
): void {
  broadcast(runId, payload)
  // Keep runs.seq_counter roughly in step so reconnects can resume.
  store.setRunSeq(runId, currentSeq(runId))
}

// ── Public entrypoint ────────────────────────────────────────────────────────

/**
 * Execute a run end-to-end. Resolves when the run finishes or aborts. Safe to
 * call once per run; a second concurrent call for the same run is a no-op.
 */
export async function startRun(runId: string): Promise<void> {
  if (activeRuns.has(runId)) {
    console.warn(`[run] ${runId} already active — ignoring duplicate start`)
    return
  }

  const run = store.getRun(runId)
  if (!run) {
    console.warn(`[run] ${runId} not found`)
    return
  }

  // Restore the persisted seq so live seq numbers continue monotonically.
  primeSeq(runId, store.getRunSeq(runId))

  const state: RunState = {
    runId,
    projectId: run.projectId,
    aborted: false,
    frameHz: 2,
    startedAt: Date.now(),
  }
  activeRuns.set(runId, state)

  store.setRunStatus(runId, 'running')
  emitAndPersistSeq(runId, {
    type: 'run_lifecycle',
    runStatus: 'running',
  })

  const cases = store.getRunnableCases(run.projectId)
  const targetUrl = store.getProjectTargetUrl(run.projectId)

  let browser: Browser | null = null
  let summary = ''

  try {
    browser = await launchBrowser()
    if (!browser) {
      // Could not launch Playwright — abort gracefully (don't fail cases).
      store.setRunStatus(runId, 'aborted')
      store.addAudit(
        run.projectId,
        'ran',
        'Run aborted — could not launch the browser engine.',
      )
      emitAndPersistSeq(runId, {
        type: 'run_lifecycle',
        runStatus: 'aborted',
        summary: 'Browser engine unavailable.',
      })
      emitAndPersistSeq(runId, {
        type: 'notice',
        level: 'warn',
        text: 'Could not launch a browser; no cases were executed.',
      })
      return
    }

    let passed = 0
    let failed = 0
    let escalated = 0

    for (const tc of cases) {
      if (state.aborted) break
      const outcome = await runCase(state, browser, tc, targetUrl)
      if (outcome === 'pass') passed++
      else if (outcome === 'fail') failed++
      else if (outcome === 'escalate') escalated++
    }

    summary = `${passed} passed · ${failed} failed · ${escalated} relayed to humans`

    if (state.aborted) {
      store.setRunStatus(runId, 'aborted')
      store.addAudit(run.projectId, 'ran', `Run aborted. ${summary}.`)
      emitAndPersistSeq(runId, {
        type: 'run_lifecycle',
        runStatus: 'aborted',
        summary,
      })
    } else {
      store.setRunStatus(runId, 'finished')
      store.addAudit(run.projectId, 'ran', `Run finished. ${summary}.`)
      emitAndPersistSeq(runId, {
        type: 'run_lifecycle',
        runStatus: 'finished',
        summary,
      })
    }
  } catch (err) {
    // Unexpected orchestration failure — abort gracefully, never strand the run.
    console.error('[run] orchestration error:', err)
    store.setRunStatus(runId, 'aborted')
    emitAndPersistSeq(runId, {
      type: 'run_lifecycle',
      runStatus: 'aborted',
      summary: 'Run aborted due to an internal error.',
    })
  } finally {
    if (browser) {
      await browser.close().catch(() => {})
    }
    activeRuns.delete(runId)
    lastFrameAt.delete(runId)
  }
}

// ── Per-case execution ───────────────────────────────────────────────────────

async function runCase(
  state: RunState,
  browser: Browser,
  initialCase: { id: string },
  targetUrl: string,
): Promise<'pass' | 'fail' | 'escalate' | 'skipped'> {
  const { runId, projectId } = state
  // Re-read the case fresh (assignment/edits may have changed it).
  const tc = store.getCase(initialCase.id)
  if (!tc || tc.assignee.type !== 'ai' || tc.status === 'manual') {
    return 'skipped'
  }

  // Mark running — persist THEN broadcast THEN audit.
  store.resetCaseActions(tc.id)
  store.setCaseStatus(tc.id, 'running')
  emitAndPersistSeq(runId, {
    type: 'case_status',
    caseId: tc.id,
    status: 'running',
  })
  store.addAudit(projectId, 'ran', `${tc.assignee.name} ran ${tc.id}`, tc.id)
  emitAndPersistSeq(runId, {
    type: 'audit',
    kind: 'ran',
    caseId: tc.id,
    text: `${tc.assignee.name} ran ${tc.id}`,
  })

  let page: Page | null = null
  const history: PlannedAction[] = []
  let blocked = false
  let blockNote: string | undefined
  let lastScreenshot: string | undefined

  const caseDeadline = Date.now() + PER_CASE_BUDGET_MS

  try {
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } })

    // Initial navigation to the target.
    const navRes = await driver.execute(
      page,
      { kind: 'navigate', detail: targetUrl, url: targetUrl },
      targetUrl,
    )
    if (!navRes.ok) {
      blocked = true
      blockNote = navRes.note
    }

    let lastFailed = false
    let lastError: string | undefined

    for (let step = 0; step < MAX_STEPS && !blocked; step++) {
      if (state.aborted) break
      if (Date.now() > caseDeadline) {
        blocked = true
        blockNote = 'Case exceeded its time budget (possible hang or slow flow).'
        break
      }

      // 1) Observe (light DOM/a11y) + screenshot frame.
      const observation = await driver.observe(page, step, {
        failed: lastFailed,
        error: lastError,
      })
      lastScreenshot = await maybeFrame(state, tc.id, page, step)

      // 2) Decide the next action.
      const action = await nextAction({
        testCase: tc,
        observation,
        history,
        budgetLeft: MAX_STEPS - step,
        targetUrl,
      })

      // Log the action (persist onto case THEN broadcast).
      const logged = toAgentAction(action, state.startedAt)
      store.appendCaseAction(tc.id, logged)
      emitAndPersistSeq(runId, {
        type: 'action_log',
        caseId: tc.id,
        action: logged,
      })
      history.push(action)

      // The agent decided to escalate mid-flow.
      if (action.kind === 'escalate') {
        blocked = true
        blockNote = action.detail
        break
      }

      // 3) Execute.
      const res = await driver.execute(page, action, targetUrl)
      lastFailed = !res.ok
      lastError = res.ok ? undefined : res.note
      if (!res.ok && res.blocked) {
        blocked = true
        blockNote = res.note
        break
      }

      // The agent signalled the scenario is complete.
      if (action.done) break

      await sleep(STEP_PAUSE_MS)
    }

    // Final frame + observation for adjudication.
    const finalObs = await driver.observe(page, history.length, {
      failed: lastFailed,
      error: lastError,
    })
    const finalFrame = await maybeFrame(state, tc.id, page, history.length)
    if (finalFrame) lastScreenshot = finalFrame

    // 4) Adjudicate (Rubric B). Verdict is sanitized to honour escalation.
    const verdict = await adjudicate({
      testCase: tc,
      history,
      observation: finalObs,
      blocked,
      blockNote,
      targetUrl,
    })

    const screenshot = lastScreenshot
      ? `data:image/jpeg;base64,${lastScreenshot}`
      : tc.screenshot

    // Persist result + folded case status THEN broadcast.
    store.recordResult({
      runId,
      caseId: tc.id,
      verdict: verdict.verdict,
      confidence: verdict.confidence,
      reasons: verdict.reasons,
      humanBrief: verdict.humanBrief,
      escalationReason: verdict.escalationReason,
      screenshot,
    })

    emitAndPersistSeq(runId, {
      type: 'verdict',
      caseId: tc.id,
      verdict: verdict.verdict,
      confidence: verdict.confidence,
      reasons: verdict.reasons,
      humanBrief: verdict.humanBrief,
      screenshot,
    })

    const status: CaseStatus =
      verdict.verdict === 'pass'
        ? 'pass'
        : verdict.verdict === 'fail'
          ? 'fail'
          : 'needs_human'

    emitAndPersistSeq(runId, {
      type: 'case_status',
      caseId: tc.id,
      status,
      confidence: verdict.confidence,
      escalationReason: verdict.escalationReason,
    })

    // Audit + audit event.
    const auditKind =
      verdict.verdict === 'pass'
        ? 'passed'
        : verdict.verdict === 'fail'
          ? 'failed'
          : 'escalated'
    const auditText =
      verdict.verdict === 'escalate'
        ? `${tc.id} escalated to a human — ${verdict.escalationReason ?? 'low confidence'} (confidence ${verdict.confidence.toFixed(2)})`
        : `${tc.id} ${verdict.verdict === 'pass' ? 'passed' : 'failed'} (confidence ${verdict.confidence.toFixed(2)})`
    store.addAudit(projectId, auditKind, auditText, tc.id)
    emitAndPersistSeq(runId, {
      type: 'audit',
      kind: auditKind,
      caseId: tc.id,
      text: auditText,
    })

    return verdict.verdict
  } catch (err) {
    // Any unexpected error in a single case → escalate that case, never fail it.
    console.warn(`[run] case ${tc.id} errored:`, err)
    const note = (err as Error).message
    const verdict = await adjudicate({
      testCase: tc,
      history,
      observation: {
        stepIndex: history.length,
        url: targetUrl,
        title: '',
        visibleText: '',
        landmarks: [],
        lastActionFailed: true,
        lastError: note,
      },
      blocked: true,
      blockNote: note,
      targetUrl,
    })
    store.recordResult({
      runId,
      caseId: tc.id,
      verdict: verdict.verdict,
      confidence: verdict.confidence,
      reasons: verdict.reasons,
      humanBrief: verdict.humanBrief,
      escalationReason: verdict.escalationReason,
      screenshot: lastScreenshot
        ? `data:image/jpeg;base64,${lastScreenshot}`
        : tc.screenshot,
    })
    emitAndPersistSeq(runId, {
      type: 'case_status',
      caseId: tc.id,
      status: 'needs_human',
      confidence: verdict.confidence,
      escalationReason: verdict.escalationReason,
    })
    store.addAudit(
      projectId,
      'escalated',
      `${tc.id} escalated to a human — execution error (${note})`,
      tc.id,
    )
    return 'escalate'
  } finally {
    if (page) await page.close().catch(() => {})
  }
}

// ── Frame emission (throttled, persist-free — frames aren't stored) ──────────

async function maybeFrame(
  state: RunState,
  caseId: string,
  page: Page,
  stepHint: number,
): Promise<string | undefined> {
  if (!frameAllowed(state.runId, state.frameHz)) return undefined
  const data = await driver.screenshotJpeg(page, 55)
  if (!data) return undefined
  // Frames are ephemeral live data, not persisted; broadcast directly.
  broadcast(state.runId, {
    type: 'frame',
    caseId,
    mime: 'image/jpeg',
    data,
    stepHint,
  })
  store.setRunSeq(state.runId, currentSeq(state.runId))
  return data
}

// ── Browser launch (fail-soft) ───────────────────────────────────────────────

async function launchBrowser(): Promise<Browser | null> {
  try {
    return await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    })
  } catch (err) {
    console.error('[run] chromium.launch failed:', (err as Error).message)
    return null
  }
}

// ── small utilities ──────────────────────────────────────────────────────────

function toAgentAction(action: PlannedAction, startedAt: number): AgentAction {
  return {
    kind: action.kind,
    detail: action.detail,
    at: Math.max(0, Math.round((Date.now() - startedAt) / 1000)),
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

// ─────────────────────────────────────────────────────────────────────────────
// WebSocket wiring — snapshot on connect, replay seq, and command handling.
// Registered once at module load (side-effect import from routes or entrypoint).
// ─────────────────────────────────────────────────────────────────────────────

function buildSnapshot(runId: string): ServerEvent | null {
  const run = store.getRun(runId)
  if (!run) return null
  const cases = store.getProjectCases(run.projectId).map((c) => ({
    id: c.id,
    status: c.status,
    confidence: c.confidence,
    assignee: c.assignee,
    priority: c.priority,
  }))
  // Stamp the snapshot at the current seq without advancing the monotonic
  // counter (snapshots are reference state, not new events).
  return {
    v: 1,
    runId,
    seq: currentSeq(runId),
    ts: new Date().toISOString(),
    type: 'snapshot',
    runStatus: run.status,
    cases,
  }
}

setOnConnect((conn: WsConnection) => {
  // Ensure the run's seq is primed from the DB so the snapshot seq is correct.
  primeSeq(conn.runId, store.getRunSeq(conn.runId))
  const snapshot = buildSnapshot(conn.runId)
  if (snapshot) sendTo(conn.ws, snapshot)
})

setCommandHandler(async (conn: WsConnection, command) => {
  switch (command.type) {
    case 'hello': {
      // Reply with a fresh snapshot (the client replays from there).
      primeSeq(conn.runId, store.getRunSeq(conn.runId))
      const snapshot = buildSnapshot(conn.runId)
      if (snapshot) sendTo(conn.ws, snapshot)
      return
    }
    case 'start': {
      // Idempotent: if the run is already active, this is a no-op.
      if (!isRunActive(conn.runId)) {
        // Fire-and-forget; errors are handled inside startRun.
        void startRun(conn.runId)
      }
      return
    }
    case 'abort': {
      abortRun(conn.runId)
      return
    }
    case 'set_frame_rate': {
      const st = activeRuns.get(conn.runId)
      if (st) st.frameHz = command.hz
      return
    }
    default:
      return
  }
})
