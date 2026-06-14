// ─────────────────────────────────────────────────────────────────────────────
// Route registry — the HTTP seam other lanes plug into.
//
// Each feature lane builds its own Hono sub-app and registers it here with a
// base path. index.ts mounts the registry under /api after all lanes have
// registered, so adding routes never means editing index.ts.
//
//   import { registerRoutes } from '../routes/registry.ts'
//   const r = new Hono()
//   r.get('/', ...) ; r.post('/:id/start', ...)
//   registerRoutes('/runs', r)   // → GET /api/runs, POST /api/runs/:id/start
// ─────────────────────────────────────────────────────────────────────────────

import { Hono } from 'hono'

interface Registration {
  basePath: string
  app: Hono
}

const registrations: Registration[] = []

/**
 * Register a sub-router under a base path (relative to /api).
 * `basePath` should start with '/'. Order of registration is preserved.
 */
export function registerRoutes(basePath: string, app: Hono): void {
  const path = basePath.startsWith('/') ? basePath : `/${basePath}`
  registrations.push({ basePath: path, app })
}

/** Mount every registered sub-router onto the given /api Hono app. */
export function mountRegistered(api: Hono): void {
  for (const { basePath, app } of registrations) {
    api.route(basePath, app)
  }
}

/** Registered base paths (diagnostics / tests). */
export function registeredPaths(): string[] {
  return registrations.map((r) => r.basePath)
}
