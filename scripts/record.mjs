// Auto-records a real .webm of the BlackBox money-shot demo using Playwright's
// built-in video capture. Run: cd scripts && npm i && node record.mjs
// Output: scripts/recordings/blackbox-demo.webm
import { chromium } from 'playwright-core'
import os from 'node:os'
import { rename, readdir, mkdir } from 'node:fs/promises'

const EXEC = `${os.homedir()}/Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const BASE = process.env.BASE || 'http://localhost:5180'
const OUT = new URL('./recordings/', import.meta.url).pathname
const SPEED = Number(process.env.SPEED || 1)
const hold = (ms) => new Promise((r) => setTimeout(r, ms * SPEED))

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: EXEC })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
})
const page = await ctx.newPage()
const log = (...a) => console.log(...a)

log('● recording…')
await page.goto(BASE, { waitUntil: 'networkidle' })
await hold(600)

// Dark mode for the demo
const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
if (!isDark) {
  await page.getByRole('button', { name: 'Toggle theme' }).click()
  await hold(500)
}

// Open the seeded project
await page.getByText('Demo Store — checkout revamp').first().click()
await page.waitForURL(/\/board/, { timeout: 8000 })
await hold(1200)

// Run the agents → Live Run Theater
await page.getByRole('button', { name: /Run AI agents/ }).click()
await page.getByText('Live run').first().waitFor({ timeout: 8000 })
log('  theater open — agents running')
await hold(1500)

// Wait for the in-run human-in-the-loop pause (the money shot), hold on it
await page.getByText(/needs your input/i).first().waitFor({ timeout: 90000 })
log('  HITL pause reached — holding')
await hold(4500)

// Answer it: reject as fail with a reason (matches DEMO.md beat)
const reply = page.getByRole('textbox')
if (await reply.count()) {
  await reply.first().click()
  await reply.first().type('Too terse — rejecting. The confirmation should name what they signed up for.', { delay: 28 })
  await hold(800)
}
await page.getByRole('button', { name: 'Not acceptable — fail' }).click()
log('  resolved → fail; run resumes')
await hold(3500)

// Close the theater if still open, head to the Report
const closeBtn = page.getByRole('button', { name: /close/i })
if (await closeBtn.count()) { await closeBtn.first().click().catch(() => {}) }
await hold(600)
await page.getByRole('link', { name: 'Report' }).click().catch(() => {})
await page.waitForURL(/\/report/, { timeout: 6000 }).catch(() => {})
await hold(3000)

await ctx.close() // flush the video
await browser.close()

// Rename the random video file to a friendly name
const files = (await readdir(OUT)).filter((f) => f.endsWith('.webm'))
const latest = files.sort().at(-1)
if (latest) {
  await rename(OUT + latest, OUT + 'blackbox-demo.webm')
  log(`✓ saved: scripts/recordings/blackbox-demo.webm`)
} else {
  log('✗ no video produced')
}
