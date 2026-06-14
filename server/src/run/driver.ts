// ─────────────────────────────────────────────────────────────────────────────
// Playwright driver — the browser-execution adapter for the run loop.
//
// Wraps a single Playwright `Page` with three primitives the orchestrator needs:
//   • observe()         — capture a light DOM/a11y observation (url, title,
//                         visible text, interactable landmarks).
//   • screenshotJpeg()  — a base64 JPEG of the viewport for the live stream.
//   • execute(action)   — perform a PlannedAction with role/text/test-id
//                         selectors (Playwright best practice), fail-soft.
//
// Every operation is wrapped with a tight timeout and try/catch so a stuck page
// surfaces as a *blocker* (→ escalate) rather than hanging the run. Nothing here
// throws to the caller; failures are reported in the returned status.
// ─────────────────────────────────────────────────────────────────────────────

import type { Page } from 'playwright'
import type { PlannedAction, StepObservation } from './opus.ts'

/** Per-action timeout — short, so a missing element escalates fast. */
const ACTION_TIMEOUT = 6_000
const NAV_TIMEOUT = 12_000
const OBSERVE_TIMEOUT = 4_000

export interface ExecResult {
  ok: boolean
  /** human-readable note (what happened / why it failed). */
  note: string
  /** true when the failure is a hard blocker (missing element, nav error). */
  blocked?: boolean
}

/**
 * Capture a light observation of the current page. Best-effort: on any failure
 * it returns whatever it could read so the decision engine still has context.
 */
export async function observe(
  page: Page,
  stepIndex: number,
  last?: { failed: boolean; error?: string },
): Promise<StepObservation> {
  let url = ''
  let title = ''
  let visibleText = ''
  let landmarks: string[] = []

  try {
    url = page.url()
  } catch {
    /* ignore */
  }
  try {
    title = await withTimeout(page.title(), OBSERVE_TIMEOUT, '')
  } catch {
    /* ignore */
  }
  try {
    // This callback is serialized and executed in the browser page, not Node, so
    // `document` is a browser global. The server tsconfig's `lib` is Node-only
    // (no DOM), so reach the global through a locally-typed `globalThis` rather
    // than the ambient `document` to stay typecheck-clean without the DOM lib.
    visibleText = await withTimeout(
      page.evaluate(() => {
        const doc = (globalThis as { document?: { body?: { innerText?: string } } }).document
        const body = doc?.body
        if (!body) return ''
        const text = (body.innerText || '').replace(/\s+/g, ' ').trim()
        return text.slice(0, 1500)
      }),
      OBSERVE_TIMEOUT,
      '',
    )
  } catch {
    /* ignore */
  }
  try {
    landmarks = await withTimeout(collectLandmarks(page), OBSERVE_TIMEOUT, [])
  } catch {
    landmarks = []
  }

  return {
    stepIndex,
    url,
    title,
    visibleText,
    landmarks,
    lastActionFailed: last?.failed,
    lastError: last?.error,
  }
}

/** A compact list of interactable landmarks (role + accessible name). */
async function collectLandmarks(page: Page): Promise<string[]> {
  const out: string[] = []
  const seen = new Set<string>()

  async function add(role: string, names: string[]) {
    for (const n of names) {
      const label = `${role}: ${n}`.slice(0, 80)
      if (n && !seen.has(label)) {
        seen.add(label)
        out.push(label)
      }
    }
  }

  // Limit each role so we never serialize a huge page.
  const roles: Array<Parameters<Page['getByRole']>[0]> = [
    'button',
    'link',
    'textbox',
    'heading',
  ]
  for (const role of roles) {
    try {
      const loc = page.getByRole(role)
      const count = Math.min(await loc.count(), 12)
      const names: string[] = []
      for (let i = 0; i < count; i++) {
        const t = (await loc.nth(i).innerText().catch(() => ''))
          .replace(/\s+/g, ' ')
          .trim()
        const aria =
          (await loc.nth(i).getAttribute('aria-label').catch(() => null)) ?? ''
        const name = t || aria
        if (name) names.push(name.slice(0, 40))
      }
      await add(role, names)
    } catch {
      /* role query failed — skip */
    }
    if (out.length > 40) break
  }
  return out
}

/** A base64-encoded JPEG of the current viewport (for the live frame stream). */
export async function screenshotJpeg(
  page: Page,
  quality = 55,
): Promise<string | null> {
  try {
    const buf = await withTimeout(
      page.screenshot({ type: 'jpeg', quality, timeout: ACTION_TIMEOUT }),
      ACTION_TIMEOUT + 500,
      null,
    )
    return buf ? Buffer.from(buf).toString('base64') : null
  } catch {
    return null
  }
}

/**
 * Execute a planned action. Never throws — a failure is reported via the result
 * (and `blocked:true` for hard blockers the orchestrator must escalate on).
 */
export async function execute(
  page: Page,
  action: PlannedAction,
  targetUrl: string,
): Promise<ExecResult> {
  try {
    switch (action.kind) {
      case 'navigate':
        return await doNavigate(page, action, targetUrl)
      case 'click':
        return await doClick(page, action)
      case 'type':
        return await doType(page, action)
      case 'assert':
        return await doAssert(page, action)
      case 'screenshot':
        // Handled by the frame stream; a no-op success here.
        return { ok: true, note: 'Captured a screenshot of the current state.' }
      case 'escalate':
        return {
          ok: false,
          blocked: true,
          note: action.detail || 'Agent chose to escalate.',
        }
      default:
        return { ok: true, note: `No-op for action "${String(action.kind)}".` }
    }
  } catch (err) {
    return {
      ok: false,
      blocked: true,
      note: `Action "${action.kind}" failed: ${(err as Error).message}`,
    }
  }
}

async function doNavigate(
  page: Page,
  action: PlannedAction,
  targetUrl: string,
): Promise<ExecResult> {
  const dest = resolveUrl(action.url ?? action.detail, targetUrl)
  try {
    await page.goto(dest, { timeout: NAV_TIMEOUT, waitUntil: 'domcontentloaded' })
    return { ok: true, note: `Navigated to ${dest}` }
  } catch (err) {
    return {
      ok: false,
      blocked: true,
      note: `Could not navigate to ${dest}: ${(err as Error).message}`,
    }
  }
}

async function doClick(page: Page, action: PlannedAction): Promise<ExecResult> {
  const target = action.selector ?? extractQuoted(action.detail)
  const locator = bestLocator(page, target, ['button', 'link'])
  if (!locator) {
    return {
      ok: false,
      blocked: true,
      note: `No clickable element matched "${target ?? action.detail}".`,
    }
  }
  try {
    await locator.first().click({ timeout: ACTION_TIMEOUT })
    await page
      .waitForLoadState('domcontentloaded', { timeout: 2_000 })
      .catch(() => {})
    return { ok: true, note: `Clicked ${describe(target, action.detail)}` }
  } catch (err) {
    return {
      ok: false,
      blocked: true,
      note: `Could not click ${describe(target, action.detail)}: ${(err as Error).message}`,
    }
  }
}

async function doType(page: Page, action: PlannedAction): Promise<ExecResult> {
  const value = action.text ?? extractQuoted(action.detail) ?? ''
  // Prefer an explicitly hinted field; otherwise the first visible textbox.
  const fieldHint = action.selector
  let locator =
    fieldHint != null
      ? bestLocator(page, fieldHint, ['textbox'])
      : null
  if (!locator) {
    locator = firstTextbox(page)
  }
  if (!locator) {
    return {
      ok: false,
      blocked: true,
      note: `No input field found to type "${value}".`,
    }
  }
  try {
    await locator.first().fill(value, { timeout: ACTION_TIMEOUT })
    return { ok: true, note: `Typed "${value}"` }
  } catch (err) {
    return {
      ok: false,
      blocked: true,
      note: `Could not type "${value}": ${(err as Error).message}`,
    }
  }
}

async function doAssert(page: Page, action: PlannedAction): Promise<ExecResult> {
  // A soft observation: we read the page so the decision engine can judge, but
  // an assertion never blocks — adjudication owns the verdict.
  const needle = action.text ?? extractQuoted(action.detail)
  if (!needle) {
    return { ok: true, note: `Observed page state for: ${action.detail}` }
  }
  try {
    const found = await page
      .getByText(needle, { exact: false })
      .first()
      .isVisible({ timeout: 1_500 })
      .catch(() => false)
    return {
      ok: true,
      note: found
        ? `Observed "${needle}" on the page.`
        : `Did not observe "${needle}" on the page.`,
    }
  } catch {
    return { ok: true, note: `Observed page state for: ${action.detail}` }
  }
}

// ── locator helpers (role / text / test-id preferred over CSS) ───────────────

import type { Locator } from 'playwright'

/** Find the most likely locator for a textual target across the given roles. */
function bestLocator(
  page: Page,
  target: string | undefined,
  roles: Array<'button' | 'link' | 'textbox'>,
): Locator | null {
  if (target && target.trim()) {
    const name = target.trim()
    // 1) test-id
    const byTestId = page.getByTestId(name)
    // 2) role + accessible name (exact-ish, case-insensitive)
    for (const role of roles) {
      const byRole = page.getByRole(role, { name, exact: false })
      // We can't synchronously count; return the role locator and let the
      // caller's timeout handle absence. Prefer role match first.
      void byRole
    }
    // Return a combined preference: role(button/link) by name, falling back to
    // text. Playwright `.or()` tries them in order.
    let loc: Locator | null = null
    for (const role of roles) {
      const r = page.getByRole(role, { name, exact: false })
      loc = loc ? loc.or(r) : r
    }
    if (loc) {
      loc = loc.or(page.getByText(name, { exact: false }))
      loc = loc.or(byTestId)
      return loc
    }
    return page.getByText(name, { exact: false }).or(byTestId)
  }
  // No target text → first element of the first role.
  for (const role of roles) {
    return page.getByRole(role)
  }
  return null
}

function firstTextbox(page: Page): Locator {
  // textbox role covers <input type=text/email/etc> and <textarea>.
  return page
    .getByRole('textbox')
    .or(page.locator('input:not([type=hidden]):not([type=checkbox]):not([type=radio])'))
}

// ── small utilities ──────────────────────────────────────────────────────────

function extractQuoted(detail: string | undefined): string | undefined {
  if (!detail) return undefined
  const m = detail.match(/"([^"]+)"|'([^']+)'/)
  return m ? (m[1] ?? m[2]) : undefined
}

function describe(target: string | undefined, detail: string): string {
  return target ? `"${target}"` : detail
}

/**
 * Resolve a possibly-relative URL from a step against the run's target URL.
 *
 * The seeded sample store is a hash-router SPA served at `…/sample/`, where the
 * real routes are `…/sample/#/products`, `…/sample/#/cart`, `…/sample/#/search?q=…`
 * etc. The mock step strings, however, reference path-style URLs like
 * `https://app.demo.store/products` or bare paths like `/cart`. So when we rebase
 * a path onto the (hash-router) sample target we must fold the path into the
 * target's HASH, not its pathname — otherwise navigation lands on a non-existent
 * server path and the whole flow blocks.
 *
 * Rules:
 *   • An already-absolute external URL (not app.demo.store, not the sample base)
 *     is used verbatim — we don't second-guess a real target the user gave us.
 *   • Anything else (app.demo.store URL, bare path, `#/…` hash, relative ref) is
 *     reduced to its `path + search` and re-mounted as `<targetBase>#<path>`.
 *   • A bare base (`/` or empty) returns the target base itself.
 */
function resolveUrl(raw: string | undefined, targetUrl: string): string {
  if (!raw) return targetUrl

  const trimmed = raw.trim()
  const targetIsHashSpa = isSampleTarget(targetUrl)

  // Absolute URL: pass through verbatim UNLESS it's the demo.store placeholder
  // (always rebase) or it already points at the sample target host.
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed)
      const target = new URL(targetUrl)
      const isDemoStore = /demo\.store$/i.test(u.hostname)
      const sameHost = u.host === target.host
      if (!isDemoStore && !sameHost) return trimmed
      return mountHashRoute(pathFromUrl(u), targetUrl)
    } catch {
      return targetUrl
    }
  }

  // A hash route (`#/products`) → mount its path on the target base.
  if (trimmed.startsWith('#')) {
    return mountHashRoute(trimmed.replace(/^#/, ''), targetUrl)
  }

  // A bare or relative path → mount as a hash route on a hash-router target,
  // otherwise a plain join (non-SPA external targets).
  if (targetIsHashSpa) {
    return mountHashRoute(trimmed, targetUrl)
  }
  try {
    return new URL(trimmed, targetUrl).toString()
  } catch {
    return targetUrl
  }
}

/**
 * True when the target is the seeded hash-router sample store. Heuristic: the
 * contract default (`…/sample/`) or any localhost target that serves the SPA.
 * Kept narrow so real external targets aren't forced into hash routing.
 */
function isSampleTarget(targetUrl: string): boolean {
  try {
    const u = new URL(targetUrl)
    return /\/sample\/?$/.test(u.pathname) || u.pathname.includes('/sample/')
  } catch {
    return /\/sample\/?/.test(targetUrl)
  }
}

/** The `path + search` of a URL, with a leading `/sample` base stripped. */
function pathFromUrl(u: URL): string {
  // If the placeholder URL itself carried the route in its hash, prefer that.
  if (u.hash && u.hash.length > 1) return u.hash.replace(/^#/, '')
  const path = (u.pathname + u.search).replace(/^\/sample(?=\/|$)/, '')
  return path || '/'
}

/**
 * Mount a route path onto a hash-router target base:
 *   ('/products', 'http://h/sample/') → 'http://h/sample/#/products'
 *   ('/',         'http://h/sample/') → 'http://h/sample/'   (base, no empty hash)
 */
function mountHashRoute(path: string, targetUrl: string): string {
  let p = path.trim()
  // Strip an accidental leading 'sample/' or '/sample' from a rebased path.
  p = p.replace(/^\/?sample(?=\/|$)/, '')
  if (!p.startsWith('/')) p = `/${p}`
  // Base origin+path of the target, without any existing hash/query.
  let base: string
  try {
    const t = new URL(targetUrl)
    base = `${t.origin}${t.pathname}`
  } catch {
    base = targetUrl.split('#')[0] ?? targetUrl
  }
  if (p === '/' || p === '') return base
  return `${base}#${p}`
}

/** Race a promise against a timeout, resolving to `fallback` if it times out. */
function withTimeout<T>(
  p: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false
    const t = setTimeout(() => {
      if (!settled) {
        settled = true
        resolve(fallback)
      }
    }, ms)
    p.then(
      (v) => {
        if (!settled) {
          settled = true
          clearTimeout(t)
          resolve(v)
        }
      },
      () => {
        if (!settled) {
          settled = true
          clearTimeout(t)
          resolve(fallback)
        }
      },
    )
  })
}
