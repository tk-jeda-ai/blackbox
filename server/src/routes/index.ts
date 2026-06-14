// ─────────────────────────────────────────────────────────────────────────────
// Routes aggregator — the single import the entrypoint pulls in to wire up all
// feature routers. Each feature lane adds ONE side-effect import line here; the
// imported module calls `registerRoutes(basePath, router)` at module load.
//
// FOUNDATION provides this file with no feature routers yet. Other lanes append
// their imports below the marker — they do NOT edit index.ts (the entrypoint).
//
// Example a lane adds:
//   import './projects.ts'      // registers '/projects'
//   import './cases.ts'         // registers '/cases'
//   import './runs.ts'          // registers '/runs'
//   import './credentials.ts'   // registers '/credentials' & '/projects/:id/...'
//
// ── FEATURE ROUTERS (lanes append imports below this line) ───────────────────

import './projects.ts' // registers '/projects' (+ discover/knowledge/generate/cases/audit/credentials)
import './cases.ts' // registers '/cases' (patch/delete/assign/resolve)
import './runs.ts' // registers '/runs' (create/start/get)
import './credentials.ts' // registers '/credentials' (activate/delete)

// Run lane: no router, but importing it at boot registers the WebSocket hooks
// (setOnConnect → DB snapshot on connect; setCommandHandler → hello/start/abort/
// set_frame_rate) so a client that connects BEFORE the first REST start still
// gets its snapshot and can drive the run over the socket.
import '../run/index.ts'

export {}
