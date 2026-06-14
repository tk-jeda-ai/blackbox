// ─────────────────────────────────────────────────────────────────────────────
// BlackBox local server — entrypoint.
//
// Boots the SQLite store (+ idempotent seed), builds the Hono app (CORS, health,
// /sample static target, mounted feature routers), and attaches the WebSocket
// server to the same Node http server. Designed to be portable to Cloudflare
// later: Hono is the HTTP layer; SQLite / ws / Playwright are swappable adapters.
// ─────────────────────────────────────────────────────────────────────────────

import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { serveStatic } from '@hono/node-server/serve-static'
import { serve } from '@hono/node-server'
import { relative } from 'node:path'

import { config, WEB_SAMPLE_DIR } from './config.ts'
import { applySchema } from './db/index.ts'
import { seedIfEmpty } from './db/seed.ts'
import { mountRegistered } from './routes/registry.ts'
import { attachWebSocket } from './realtime/ws.ts'

// Side-effect imports: feature lanes register their routers here. Each lane adds
// its own line (e.g. `import './routes/projects.ts'`). Wrapped so a missing or
// failing lane never blocks boot of the others.
import './routes/index.ts'

// ── Database ─────────────────────────────────────────────────────────────────
applySchema()
seedIfEmpty()

// ── HTTP app ─────────────────────────────────────────────────────────────────
export const app = new Hono()

app.use(
  '*',
  cors({
    origin: config.corsOrigins,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
)

// API namespace. Health is always present; feature lanes attach via the registry.
const api = new Hono()
api.get('/health', (c) =>
  c.json({
    ok: true,
    service: 'blackbox-server',
    anthropic: config.hasAnthropic ? 'live' : 'stub',
    ts: new Date().toISOString(),
  }),
)
mountRegistered(api)
app.route('/api', api)

// Serve the seeded sample store at /sample/ (default run target).
// @hono/node-server's serveStatic resolves `root` relative to the process cwd,
// so compute the relative path to web-sample to stay cwd-independent. Strip the
// `/sample` prefix and serve index.html for the bare `/sample/` request.
const sampleRoot = relative(process.cwd(), WEB_SAMPLE_DIR) || '.'
app.use(
  '/sample/*',
  serveStatic({
    root: sampleRoot,
    rewriteRequestPath: (path) => {
      const stripped = path.replace(/^\/sample/, '') || '/'
      return stripped === '/' ? '/index.html' : stripped
    },
  }),
)
app.get('/sample', (c) => c.redirect('/sample/'))

app.get('/', (c) => c.text('BlackBox server — see /api/health'))

// ── Boot ─────────────────────────────────────────────────────────────────────
const server = serve(
  { fetch: app.fetch, port: config.port },
  (info) => {
    console.log(`[blackbox] http://localhost:${info.port}`)
    console.log(`[blackbox]   REST    → http://localhost:${info.port}/api`)
    console.log(`[blackbox]   sample  → http://localhost:${info.port}/sample/`)
    console.log(`[blackbox]   ws      → ws://localhost:${info.port}/ws?runId=<id>`)
    console.log(
      `[blackbox]   opus    → ${config.hasAnthropic ? 'live (claude-opus-4-8)' : 'deterministic stub'}`,
    )
  },
)

// Attach the WebSocket server to the underlying Node http server.
attachWebSocket(server as unknown as import('node:http').Server)

// Graceful shutdown so `tsx watch` restarts don't leak the port.
function shutdown(signal: string) {
  console.log(`[blackbox] ${signal} — shutting down`)
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
