/**
 * BlackBox — Deterministic Demo Driver
 * ====================================
 *
 * Self-contained Playwright script that drives the LIVE BlackBox prototype
 * (http://localhost:5180) through the one ideal recording take, smoothly paced
 * for screen capture. It is a tour guide, not a test: every action has a
 * deliberate hold so a narrator can speak over the money shots.
 *
 * The take:
 *   1. Open the seeded "Demo Store" project from Projects home.
 *   2. Ensure DARK MODE (clicks the theme toggle only if the page is light).
 *   3. Click "Run AI agents" and let the Live Run Theater play.
 *   4. HOLD on the in-run human-in-the-loop pause ("needs your input" right rail)
 *      so a narrator can land the money shot (the agent asking a human).
 *   5. Type a short reply and click "Looks good — pass" to resume the run.
 *   6. Let the run finish, then open the Report from the sidebar.
 *
 * HOW TO RUN (for recording):
 *   1. Make sure the prototype dev server is up at http://localhost:5180.
 *   2. cd scripts && npm i && npm run demo
 *   3. A headed Chrome window opens at 1440x900 — START YOUR SCREEN RECORDING
 *      now (or just before running) and let the driver perform the whole take.
 *
 * Headless smoke check (no window, for CI / verification):
 *   HEADLESS=1 npm run demo
 *
 * Tuning:
 *   - SPEED scales every pause (1 = filmed cadence; lower = faster/snappier).
 *     e.g. SPEED=0.4 npm run demo   for a quick dry run.
 *   - BASE_URL overrides the target (default http://localhost:5180).
 */

import { chromium } from 'playwright-core'
import { homedir } from 'node:os'
import { join } from 'node:path'

// ── Config ────────────────────────────────────────────────────────────────────

// The cached "Google Chrome for Testing" chromium that ships with Playwright.
const EXECUTABLE_PATH = join(
  homedir(),
  'Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64',
  'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
)

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:5180'
const HEADLESS = process.env.HEADLESS === '1'

// Master pacing knob. 1 = the filmed, narratable cadence. Scale everything by it
// so a single env override speeds up dry runs without re-timing each beat.
const SPEED = process.env.SPEED ? Number(process.env.SPEED) : 1

const VIEWPORT = { width: 1440, height: 900 }

// ── Pacing helpers ──────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms * SPEED))

// Named beats — small awaits between actions, generous holds on the money shots.
const beat = {
  tick: () => sleep(450), // tiny settle after a click
  short: () => sleep(900), // between minor actions
  read: () => sleep(1800), // let the viewer read a screen
  hold: () => sleep(2600), // a deliberate hold on something good
  money: () => sleep(4000), // the money shot — narrator speaks here
}

const log = (msg) => console.log(`  · ${msg}`)

// ── The take ────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\nBlackBox demo driver')
  console.log(`  target  : ${BASE_URL}`)
  console.log(`  headless: ${HEADLESS}`)
  console.log(`  speed   : ${SPEED}\n`)

  const browser = await chromium.launch({
    executablePath: EXECUTABLE_PATH,
    headless: HEADLESS,
    args: [`--window-size=${VIEWPORT.width},${VIEWPORT.height}`],
  })

  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2, // crisp screen capture on retina
    reducedMotion: 'no-preference', // we WANT the animations on film
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)

  try {
    // ── 1. Land on Projects home ──────────────────────────────────────────────
    log('Opening Projects home…')
    await page.goto(BASE_URL, { waitUntil: 'networkidle' })
    await beat.read()

    // ── 2. Open the seeded "Demo Store" project ───────────────────────────────
    log('Opening the seeded Demo Store project…')
    // The project card is a role="button" whose accessible name is the project
    // title ("Demo Store — checkout revamp"). Match on "Demo Store" loosely.
    const projectCard = page
      .getByRole('button', { name: /Demo Store/i })
      .first()
    await projectCard.waitFor({ state: 'visible' })
    await projectCard.hover()
    await beat.tick()
    await projectCard.click()

    // Land on the board.
    await page.waitForURL(/\/p\/demo-store\/board/, { timeout: 15_000 })
    await page.getByRole('button', { name: /Run AI agents/i }).waitFor({ state: 'visible' })
    await beat.read()

    // ── 3. Ensure DARK MODE ───────────────────────────────────────────────────
    log('Ensuring dark mode…')
    const isDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    )
    if (!isDark) {
      log('Page is light — flipping the theme toggle to dark.')
      await page.getByRole('button', { name: /Toggle theme/i }).click()
      // Wait for the .dark class to actually land before continuing.
      await page.waitForFunction(() =>
        document.documentElement.classList.contains('dark'),
      )
      await beat.short()
    } else {
      log('Already dark — leaving it.')
    }
    await beat.read()

    // ── 3.5. Queue the relayed case for an agent retry ────────────────────────
    // On a fresh board the seeded run already left TC-05 ("Newsletter
    // confirmation message…") as a "Needs human" relay row — so a plain run only
    // re-runs the two still-queued cases and never hits the in-run pause. To get
    // the human-in-the-loop money shot, a lead reassigns that relayed case to an
    // AI agent: the store flips it back to `queued` while keeping its
    // needs_human outcome, so the next run pauses on it live. This is a natural
    // demo action and requires no app changes.
    log('Assigning the relayed case (TC-05) to an AI agent so it re-runs live…')
    const tc05Row = page.locator('tbody tr', { hasText: 'TC-05' })
    await tc05Row.scrollIntoViewIfNeeded()
    await beat.short()
    // Open the row's assignee menu (the chip button in the Assignee cell).
    const assigneeChip = tc05Row.getByRole('button').filter({ hasText: /Agent|Priya|Sam/i }).first()
    await assigneeChip.click()
    await beat.tick()
    // Pick an AI agent from the menu — this requeues the case.
    await page.getByRole('menuitem', { name: /Agent Beacon/i }).click()
    // Wait for the row to actually flip to Queued before running.
    await tc05Row.getByText(/Queued/i).waitFor({ state: 'visible', timeout: 10_000 })
    await beat.read()

    // ── 4. Run the AI agents → Live Run Theater ───────────────────────────────
    log('Dispatching AI agents…')
    const runButton = page.getByRole('button', { name: /Run AI agents/i })
    await runButton.hover()
    await beat.tick()
    await runButton.click()

    // The Live Run Theater is a role="dialog" labelled "Live agent run".
    const theater = page.getByRole('dialog', { name: /Live agent run/i })
    await theater.waitFor({ state: 'visible' })
    log('Live Run Theater is up — watching the agents work…')
    await beat.hold()

    // Let the run play through the early cases. The driver does not poke the UI
    // here — it just holds so the queue rail, browser frame, and action log can
    // breathe on camera while cases flip queued → running → pass/fail.
    await beat.money()
    await beat.read()

    // ── 5. Money shot: the in-run human-in-the-loop pause ─────────────────────
    log('Waiting for the agent to pause and ask for a human…')
    // When the agent reaches the needs_human case (TC-05, requeued above and
    // first in run order) it stops and surfaces the "needs your input" right rail
    // with a pass/fail control. The pass button reads "Looks good — pass"; match
    // on the prefix "Looks good" so the em-dash encoding can't trip the locator.
    // The run engine streams steps in real time (NOT scaled by SPEED), so give a
    // generous timeout independent of SPEED.
    const passButton = theater.getByRole('button', { name: /Looks good/i })
    await passButton.waitFor({ state: 'visible', timeout: 90_000 })

    // The paused badge ("Paused — needs your input") dims the center frame.
    log('Agent paused — holding on the human-in-the-loop money shot…')
    await beat.money() // ~4s hold so the narrator can land the core idea
    await beat.hold()

    // ── 6. Human resolves it inline — type a reply, then "Looks good — pass" ──
    log('Human replies and marks it a pass…')
    const reply = theater.getByRole('textbox', { name: /Reply to/i })
    await reply.click()
    await beat.tick()
    // Type with a human cadence so the keystrokes read on camera.
    await reply.pressSequentially(
      'Confirmation copy is clear and on-brand. Approving.',
      { delay: 38 * SPEED },
    )
    await beat.short()

    await passButton.hover()
    await beat.tick()
    await passButton.click()
    log('Resolved — run resumes…')
    await beat.read()

    // ── 7. Let the run finish ─────────────────────────────────────────────────
    log('Letting the run wind down…')
    // The pass button vanishes once we respond; give the remaining cases time to
    // resolve, then hold on the finished theater.
    await passButton.waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {})
    await beat.hold()
    await beat.money()

    // Close the theater to reveal the settled board (Esc, then click backdrop as
    // a fallback). The board now shows the final pass/fail/relay grid.
    log('Closing the theater to reveal the settled board…')
    await page.keyboard.press('Escape')
    await theater.waitFor({ state: 'hidden', timeout: 10_000 }).catch(async () => {
      await page.getByRole('button', { name: /^Close$/ }).click().catch(() => {})
    })
    await beat.read()

    // ── 8. Open the Report ────────────────────────────────────────────────────
    log('Opening the Report from the sidebar…')
    const reportLink = page.getByRole('link', { name: /^Report$/ })
    await reportLink.hover()
    await beat.tick()
    await reportLink.click()
    await page.waitForURL(/\/p\/demo-store\/report/, { timeout: 15_000 })

    // The Report page headlines with an h1 "Run report".
    await page.getByRole('heading', { name: /Run report/i }).waitFor({ state: 'visible' })
    log('Report is up — holding on the audit trail…')
    await beat.money()
    await beat.hold()

    console.log('\n  ✔ Demo take complete — generate → execute → relay → resolve → report.\n')
  } finally {
    // In headed (recording) mode, leave the window up briefly so the last frame
    // isn't cut off. In headless verification mode, close immediately.
    if (!HEADLESS) await sleep(2500)
    await browser.close()
  }
}

main().catch((err) => {
  console.error('\n  x Demo driver failed:\n', err)
  process.exit(1)
})
