// ─────────────────────────────────────────────────────────────────────────────
// Cross-lane integration shim.
//
// The REST lane calls into two sibling lanes it does NOT own:
//   • opus  (server/src/opus/index.ts)  — discover(project) / generatePlan(...)
//   • run   (server/src/run/index.ts)   — startRun(runId)
//
// Those modules may not exist yet (lanes land independently). To keep this lane
// typecheck-clean and boot-safe regardless of landing order, we lazy-load them
// via dynamic import behind a typed contract and fall back to a deterministic
// stub when a lane is absent. Once the real module lands, it's used as-is.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  KnowledgeItem,
  Priority,
  Project,
} from '@shared/types.ts'

// ── Opus lane contract ───────────────────────────────────────────────────────

/** A discovered feature/use-case (id minted by the repo on save). */
export interface DiscoveredItem {
  kind: 'feature' | 'usecase'
  title: string
  detail: string
  included: boolean
}

/** A generated test case (id minted by the repo on save). */
export interface GeneratedCase {
  title: string
  steps: string[]
  acceptance: string[]
  priority: Priority
  assignee: { type: 'ai' | 'human'; name: string }
  expectedOutcome?: 'pass' | 'fail' | 'needs_human'
}

interface OpusModule {
  discover(project: Project): Promise<DiscoveredItem[]> | DiscoveredItem[]
  generatePlan(
    knowledge: KnowledgeItem[],
    project?: Project,
  ): Promise<GeneratedCase[]> | GeneratedCase[]
}

interface RunModule {
  startRun(runId: string): Promise<void> | void
}

// ── Lazy module resolution (cached) ──────────────────────────────────────────

let opusPromise: Promise<OpusModule | null> | null = null
let runPromise: Promise<RunModule | null> | null = null

async function loadOpus(): Promise<OpusModule | null> {
  if (!opusPromise) {
    opusPromise = import('../opus/index.ts')
      .then((m) => m as unknown as OpusModule)
      .catch(() => null)
  }
  return opusPromise
}

async function loadRun(): Promise<RunModule | null> {
  if (!runPromise) {
    runPromise = import('../run/index.ts')
      .then((m) => m as unknown as RunModule)
      .catch(() => null)
  }
  return runPromise
}

// ── Public surface used by the routes ────────────────────────────────────────

/** Discover features/use-cases for a project (real opus or deterministic stub). */
export async function discoverFeatures(
  project: Project,
): Promise<DiscoveredItem[]> {
  const opus = await loadOpus()
  if (opus?.discover) return await opus.discover(project)
  return stubDiscover()
}

/** Generate test cases from the included knowledge (real opus or stub). */
export async function generateCases(
  knowledge: KnowledgeItem[],
  project: Project,
): Promise<GeneratedCase[]> {
  const opus = await loadOpus()
  if (opus?.generatePlan)
    return await opus.generatePlan(knowledge, project)
  return stubGenerate(knowledge)
}

/**
 * Kick off a run. Returns true once the real orchestrator has been STARTED — it
 * does NOT wait for the run to finish: the orchestrator streams progress over the
 * WebSocket and a browser run can take minutes, so the HTTP /start call must
 * return promptly so the client can connect and watch. The long-running promise
 * is detached; its errors are swallowed here (the run lane handles them
 * internally and reflects an 'aborted' lifecycle over the socket).
 *
 * When the run lane is absent the caller still has a created run + queued results
 * persisted; we just can't drive the browser (returns false so the route notes it).
 */
export async function startRunOrchestrator(runId: string): Promise<boolean> {
  const runMod = await loadRun()
  if (runMod?.startRun) {
    // Fire-and-forget: start the run, don't await its completion.
    void Promise.resolve(runMod.startRun(runId)).catch((err) => {
      console.error(`[run] startRun(${runId}) failed:`, err)
    })
    return true
  }
  return false
}

// ── Deterministic fallbacks (offline-safe; mirror the demo content) ───────────

function stubDiscover(): DiscoveredItem[] {
  return [
    { kind: 'feature', title: 'Product catalog & detail', detail: 'Browse listing, open a product, view price and description.', included: true },
    { kind: 'feature', title: 'Cart & quantity management', detail: 'Add/remove items, change quantity, see running total.', included: true },
    { kind: 'usecase', title: 'Checkout & payment', detail: 'Enter email + shipping + card, place an order, see confirmation.', included: true },
    { kind: 'feature', title: 'Promo codes', detail: 'Apply a discount code on the cart; valid and invalid handling.', included: true },
    { kind: 'feature', title: 'Search', detail: 'Search products by keyword and view relevant results.', included: true },
    { kind: 'usecase', title: 'Newsletter signup', detail: 'Footer email capture with a confirmation message.', included: false },
  ]
}

function stubGenerate(knowledge: KnowledgeItem[]): GeneratedCase[] {
  const included = knowledge.filter((k) => k.included)
  const aiNames = ['Agent Atlas', 'Agent Beacon']
  return included.map((k, i) => ({
    title: `Verify ${k.title.toLowerCase()}`,
    steps: [
      `Open the target app`,
      `Exercise "${k.title}" per its description`,
      `Observe the resulting state`,
    ],
    acceptance: [
      `${k.title} behaves as described`,
      `No errors are surfaced to the user`,
    ],
    priority: (i === 0 ? 'high' : i % 3 === 0 ? 'low' : 'medium') as Priority,
    assignee: { type: 'ai' as const, name: aiNames[i % aiNames.length]! },
    expectedOutcome: 'pass' as const,
  }))
}
