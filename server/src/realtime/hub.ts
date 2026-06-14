// ─────────────────────────────────────────────────────────────────────────────
// Realtime hub — the WebSocket fan-out seam other lanes plug into.
//
// The run lane calls `broadcast(runId, event)` to push a ServerEvent to every
// client subscribed to that run. The hub stamps the protocol envelope
// (v / runId / seq / ts) so callers only supply the payload. Per-run sequence
// numbers are monotonic and survive within a process for reconnect/replay.
//
// `ws` is the swappable transport adapter (→ Durable Object WebSockets later).
// ─────────────────────────────────────────────────────────────────────────────

import type { WebSocket } from 'ws'
import type { ServerEvent } from '@shared/types.ts'

/**
 * The payload half of a ServerEvent — everything except the envelope fields.
 *
 * ServerEvent is a discriminated union, so a plain `Omit<ServerEvent, ...>` would
 * collapse to only the common keys (`type`). The conditional below is the
 * standard distributive-Omit trick: it maps over each member of the union so the
 * discriminant-specific fields (caseId, runStatus, kind, …) survive.
 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never

export type ServerEventPayload = DistributiveOmit<
  ServerEvent,
  'v' | 'runId' | 'seq' | 'ts'
>

interface RunChannel {
  clients: Set<WebSocket>
  seq: number
}

const channels = new Map<string, RunChannel>()

function channel(runId: string): RunChannel {
  let ch = channels.get(runId)
  if (!ch) {
    ch = { clients: new Set(), seq: 0 }
    channels.set(runId, ch)
  }
  return ch
}

/** Register a client socket for a run. Returns an unsubscribe fn. */
export function subscribe(runId: string, ws: WebSocket): () => void {
  const ch = channel(runId)
  ch.clients.add(ws)
  return () => {
    ch.clients.delete(ws)
  }
}

/** Current sequence number for a run (the last seq emitted). */
export function currentSeq(runId: string): number {
  return channels.get(runId)?.seq ?? 0
}

/** Seed/restore a run's sequence counter (e.g. from the persisted runs row). */
export function primeSeq(runId: string, seq: number): void {
  channel(runId).seq = Math.max(channel(runId).seq, seq)
}

/**
 * Stamp the envelope and fan a payload out to every subscriber of `runId`.
 * Returns the fully-formed ServerEvent (so callers can also persist it).
 */
export function broadcast(
  runId: string,
  payload: ServerEventPayload,
): ServerEvent {
  const ch = channel(runId)
  ch.seq += 1
  const event = {
    v: 1,
    runId,
    seq: ch.seq,
    ts: new Date().toISOString(),
    ...payload,
  } as ServerEvent

  const json = JSON.stringify(event)
  for (const ws of ch.clients) {
    // ws.OPEN === 1; guard so a half-closed socket never throws the loop.
    if (ws.readyState === 1) {
      try {
        ws.send(json)
      } catch {
        ch.clients.delete(ws)
      }
    }
  }
  return event
}

/** Send a single already-formed event to one socket (used for replay). */
export function sendTo(ws: WebSocket, event: ServerEvent): void {
  if (ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(event))
    } catch {
      /* fail-soft: a dead socket is harmless here */
    }
  }
}

/** Number of live subscribers for a run (diagnostics). */
export function subscriberCount(runId: string): number {
  return channels.get(runId)?.clients.size ?? 0
}
