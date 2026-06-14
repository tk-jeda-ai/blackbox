// ─────────────────────────────────────────────────────────────────────────────
// WebSocket server skeleton — attaches a `ws` server to the existing Node http
// server at path /ws, parses ?runId, subscribes the socket to the run's channel,
// and decodes inbound ClientCommands.
//
// This is the transport plumbing only. The run lane supplies the command
// handler (start/abort/set_frame_rate) and the snapshot/replay logic via
// `setCommandHandler` / `setOnConnect`; until then connections are accepted and
// kept alive so the client can connect during early milestones.
// ─────────────────────────────────────────────────────────────────────────────

import type { IncomingMessage, Server as HttpServer } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientCommand } from '@shared/types.ts'
import { subscribe } from './hub.ts'

/** Context handed to lane-supplied handlers for a single connection. */
export interface WsConnection {
  runId: string
  ws: WebSocket
}

type CommandHandler = (
  conn: WsConnection,
  command: ClientCommand,
) => void | Promise<void>

type ConnectHandler = (conn: WsConnection) => void | Promise<void>

// Lane-supplied hooks. Default no-ops keep the socket usable before the run lane
// is wired in.
let onCommand: CommandHandler = () => {}
let onConnect: ConnectHandler = () => {}

/** The run lane registers its command handler (start / abort / set_frame_rate). */
export function setCommandHandler(handler: CommandHandler): void {
  onCommand = handler
}

/** The run lane registers a per-connection hook (e.g. send a snapshot/replay). */
export function setOnConnect(handler: ConnectHandler): void {
  onConnect = handler
}

function parseRunId(url: string | undefined): string | null {
  if (!url) return null
  const q = new URL(url, 'http://localhost').searchParams.get('runId')
  return q && q.trim() ? q.trim() : null
}

/** Attach the WS server to the Node http server at /ws. */
export function attachWebSocket(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (req, socket, head) => {
    const { url } = req
    if (!url || !url.startsWith('/ws')) {
      socket.destroy()
      return
    }
    const runId = parseRunId(url)
    if (!runId) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, runId)
    })
  })

  wss.on('connection', (ws: WebSocket, _req: IncomingMessage, runId: string) => {
    const conn: WsConnection = { runId, ws }
    const unsubscribe = subscribe(runId, ws)

    Promise.resolve(onConnect(conn)).catch((err) =>
      console.warn('[ws] onConnect failed:', (err as Error).message),
    )

    ws.on('message', (raw) => {
      let command: ClientCommand
      try {
        command = JSON.parse(raw.toString()) as ClientCommand
      } catch {
        console.warn('[ws] dropped non-JSON message')
        return
      }
      Promise.resolve(onCommand(conn, command)).catch((err) =>
        console.warn('[ws] command handler failed:', (err as Error).message),
      )
    })

    ws.on('close', unsubscribe)
    ws.on('error', () => unsubscribe())
  })

  return wss
}
