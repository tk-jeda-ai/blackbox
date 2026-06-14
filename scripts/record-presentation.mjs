// Records the Plan B animated presentation (scripts/presentation/index.html) to video.
import { chromium } from 'playwright-core'
import os from 'node:os'
import { rename, readdir, mkdir } from 'node:fs/promises'

const EXEC = `${os.homedir()}/Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const PAGE = 'file://' + new URL('./presentation/index.html', import.meta.url).pathname
const OUT = new URL('./recordings/', import.meta.url).pathname
await mkdir(OUT, { recursive: true })

const browser = await chromium.launch({ executablePath: EXEC })
const ctx = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
  deviceScaleFactor: 1,
})
const page = await ctx.newPage()
const errs = []
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
page.on('pageerror', (e) => errs.push(String(e)))

await page.goto(PAGE, { waitUntil: 'load' })
const dur = await page.evaluate(() => window.__DURATION_MS || 0)
console.log('reported __DURATION_MS:', dur)
const budget = (dur && dur > 0 ? dur : 70000) + 4000
const t0 = Date.now()
// Wait for the deck to signal done, or the duration budget to elapse.
while (Date.now() - t0 < budget) {
  const done = await page.evaluate(() => window.__DONE === true).catch(() => false)
  if (done) break
  await new Promise((r) => setTimeout(r, 500))
}
await new Promise((r) => setTimeout(r, 800))
await ctx.close()
await browser.close()

const files = (await readdir(OUT)).filter((f) => f.endsWith('.webm'))
const latest = files.map((f) => ({ f, t: f })).sort((a, b) => (a.f > b.f ? 1 : -1)).at(-1)
// pick the most recently written webm that isn't the demo recording
const fresh = (await readdir(OUT)).filter((f) => f.endsWith('.webm') && f !== 'blackbox-demo.webm')
const pick = fresh.sort().at(-1) || latest?.f
if (pick) { await rename(OUT + pick, OUT + 'blackbox-presentation.webm'); console.log('✓ saved scripts/recordings/blackbox-presentation.webm') }
console.log('console errors:', errs.length)
errs.slice(0, 5).forEach((e) => console.log('  ' + e))
