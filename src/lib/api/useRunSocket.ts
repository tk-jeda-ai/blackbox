// ─────────────────────────────────────────────────────────────────────────────
// useRunSocket — live run state over the backend WebSocket.
//
// Opens ws://<host>/ws?runId=<id>, parses the ServerEvent wire protocol, and
// reduces the stream into per-case live state (status, confidence, action log,
// latest JPEG frame, verdict, escalation) plus run lifecycle. Mirrors the real
// architecture: the TestRunAgent/Node run loop emits events; this is the client
// half. Handles reconnect with lastSeq replay and exposes a send() for commands
// (start / abort / set_frame_rate). Passing a null runId keeps the socket closed.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ServerEvent,
  ClientCommand,
  CaseStatus,
  AgentAction,
  EscalationReason,
} from '@shared/types'
import { API_BASE } from './client'

// Derive the ws:// origin from the REST base (http→ws, https→wss).
function wsOrigin(): string {
  try {
    const u = new URL(API_BASE)
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
    return u.origin
  } catch {
    return 'ws://localhost:8787'
  }
}

export interface CaseLiveState {
  caseId: string
  status: CaseStatus
  confidence?: number
  escalationReason?: EscalationReason
  actions: AgentAction[]
  /** latest frame as a data URL (image/jpeg base64), if any */
  frame?: string
  frameStepHint?: number
  verdict?: 'pass' | 'fail' | 'escalate'
  reasons?: string[]
  humanBrief?: string
  screenshot?: string
}

export type ConnState = 'idle' | 'connecting' | 'open' | 'closed'

export interface RunSocketState {
  /** connection lifecycle */
  conn: ConnState
  /** run status as last reported by the server */
  runStatus: string
  /** highest seq seen — used for replay on reconnect */
  lastSeq: number
  /** per-case reduced live state, keyed by caseId */
  cases: Record<string, CaseLiveState>
  /** ordered audit/notice lines for a live ticker */
  log: { ts: string; text: string; level: 'info' | 'warn' | 'audit' }[]
  /** final summary string from run_lifecycle, if finished */
  summary?: string
}

export interface UseRunSocket extends RunSocketState {
  /** send a command to the server (no-op if socket isn't open) */
  send: (cmd: ClientCommand) => void
  start: () => void
  abort: () => void
  setFrameRate: (hz: 0 | 1 | 2 | 4) => void
}

const RECONNECT_MS = 1500
const MAX_LOG = 200

function emptyState(): RunSocketState {
  return { conn: 'idle', runStatus: 'created', lastSeq: 0, cases: {}, log: [] }
}

// Pure reducer: fold one ServerEvent into the accumulated run state.
function reduceEvent(state: RunSocketState, ev: ServerEvent): RunSocketState {
  // Ignore out-of-order/duplicate events (replay safety).
  if (ev.seq <= state.lastSeq && ev.type !== 'snapshot') return state
  const next: RunSocketState = { ...state, lastSeq: Math.max(state.lastSeq, ev.seq) }

  const upsert = (caseId: string, patch: Partial<CaseLiveState>): Record<string, CaseLiveState> => {
    const prev = next.cases[caseId] ?? { caseId, status: 'queued' as CaseStatus, actions: [] }
    return { ...next.cases, [caseId]: { ...prev, ...patch } }
  }

  const pushLog = (text: string, level: 'info' | 'warn' | 'audit'): RunSocketState['log'] => {
    const line = { ts: ev.ts, text, level }
    const arr = [...next.log, line]
    return arr.length > MAX_LOG ? arr.slice(arr.length - MAX_LOG) : arr
  }

  switch (ev.type) {
    case 'snapshot': {
      const cases: Record<string, CaseLiveState> = {}
      for (const c of ev.cases) {
        // Preserve any richer live detail we already had for this case.
        const prev = next.cases[c.id]
        cases[c.id] = {
          caseId: c.id,
          status: c.status,
          confidence: c.confidence ?? prev?.confidence,
          actions: prev?.actions ?? [],
          escalationReason: prev?.escalationReason,
          frame: prev?.frame,
          frameStepHint: prev?.frameStepHint,
          verdict: prev?.verdict,
          reasons: prev?.reasons,
          humanBrief: prev?.humanBrief,
          screenshot: prev?.screenshot,
        }
      }
      return { ...next, runStatus: ev.runStatus, cases }
    }
    case 'case_status':
      return {
        ...next,
        cases: upsert(ev.caseId, {
          status: ev.status,
          confidence: ev.confidence ?? next.cases[ev.caseId]?.confidence,
          escalationReason: ev.escalationReason ?? next.cases[ev.caseId]?.escalationReason,
        }),
      }
    case 'action_log': {
      const prev = next.cases[ev.caseId]?.actions ?? []
      return { ...next, cases: upsert(ev.caseId, { actions: [...prev, ev.action] }) }
    }
    case 'frame':
      return {
        ...next,
        cases: upsert(ev.caseId, {
          frame: `data:${ev.mime};base64,${ev.data}`,
          frameStepHint: ev.stepHint,
        }),
      }
    case 'verdict': {
      const status: CaseStatus =
        ev.verdict === 'pass' ? 'pass' : ev.verdict === 'fail' ? 'fail' : 'needs_human'
      return {
        ...next,
        cases: upsert(ev.caseId, {
          status,
          verdict: ev.verdict,
          confidence: ev.confidence,
          reasons: ev.reasons,
          humanBrief: ev.humanBrief,
          screenshot: ev.screenshot,
        }),
      }
    }
    case 'run_lifecycle':
      return { ...next, runStatus: ev.runStatus, summary: ev.summary ?? next.summary }
    case 'audit':
      return { ...next, log: pushLog(ev.text, 'audit') }
    case 'notice':
      return { ...next, log: pushLog(ev.text, ev.level) }
    default:
      return next
  }
}

/**
 * Subscribe to a run's live event stream.
 * @param runId run to watch, or null/undefined to stay disconnected.
 */
export function useRunSocket(runId: string | null | undefined): UseRunSocket {
  const [state, setState] = useState<RunSocketState>(emptyState)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectRef = useRef<number | null>(null)
  const closedByUs = useRef(false)
  // lastSeq is read inside the (re)connect handshake without re-opening on every event.
  const lastSeqRef = useRef(0)
  useEffect(() => {
    lastSeqRef.current = state.lastSeq
  }, [state.lastSeq])

  const send = useCallback((cmd: ClientCommand) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(cmd))
    }
  }, [])

  useEffect(() => {
    if (!runId) {
      setState(emptyState())
      return
    }

    closedByUs.current = false
    // Fresh run: reset accumulated state but keep the connection lifecycle visible.
    setState({ ...emptyState(), conn: 'connecting' })
    lastSeqRef.current = 0

    let disposed = false

    const connect = () => {
      if (disposed) return
      const url = `${wsOrigin()}/ws?runId=${encodeURIComponent(runId)}`
      const ws = new WebSocket(url)
      wsRef.current = ws

      ws.onopen = () => {
        setState((s) => ({ ...s, conn: 'open' }))
        // Handshake — request replay of anything past what we've already folded in.
        const hello: ClientCommand = { type: 'hello', v: 1, lastSeq: lastSeqRef.current || undefined }
        ws.send(JSON.stringify(hello))
      }

      ws.onmessage = (msg) => {
        let ev: ServerEvent
        try {
          ev = JSON.parse(typeof msg.data === 'string' ? msg.data : '') as ServerEvent
        } catch {
          return
        }
        if (!ev || ev.v !== 1 || ev.runId !== runId) return
        setState((s) => reduceEvent(s, ev))
      }

      ws.onclose = () => {
        if (disposed || closedByUs.current) {
          setState((s) => ({ ...s, conn: 'closed' }))
          return
        }
        setState((s) => ({ ...s, conn: 'connecting' }))
        // Auto-reconnect; hello replays from lastSeq so we don't lose events.
        reconnectRef.current = window.setTimeout(connect, RECONNECT_MS)
      }

      ws.onerror = () => {
        // Let onclose drive the reconnect; just close to trigger it.
        try {
          ws.close()
        } catch {
          /* ignore */
        }
      }
    }

    connect()

    return () => {
      disposed = true
      closedByUs.current = true
      if (reconnectRef.current !== null) {
        window.clearTimeout(reconnectRef.current)
        reconnectRef.current = null
      }
      const ws = wsRef.current
      wsRef.current = null
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close()
        } catch {
          /* ignore */
        }
      }
    }
  }, [runId])

  const start = useCallback(() => send({ type: 'start' }), [send])
  const abort = useCallback(() => send({ type: 'abort' }), [send])
  const setFrameRate = useCallback(
    (hz: 0 | 1 | 2 | 4) => send({ type: 'set_frame_rate', hz }),
    [send],
  )

  return useMemo<UseRunSocket>(
    () => ({ ...state, send, start, abort, setFrameRate }),
    [state, send, start, abort, setFrameRate],
  )
}
