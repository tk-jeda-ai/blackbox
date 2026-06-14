// Records the FULL BlackBox demo to a real video, with injected title cards +
// lower-third captions (matching docs/DEMO.md). Drives a FRESH project so the
// in-run human-in-the-loop pause fires. Output: scripts/recordings/blackbox-demo.webm
// Run: cd scripts && npm i && node record-full.mjs
import { chromium } from 'playwright-core'
import os from 'node:os'
import { rename, readdir, mkdir } from 'node:fs/promises'

const EXEC = `${os.homedir()}/Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`
const BASE = process.env.BASE || 'http://localhost:5180'
const OUT = new URL('./recordings/', import.meta.url).pathname
const S = Number(process.env.SPEED || 1)
const hold = (ms) => new Promise((r) => setTimeout(r, ms * S))

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: EXEC })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
})
const page = await ctx.newPage()
const log = (...a) => console.log(...a)
const cap = (t) => page.evaluate((x) => window.__cap?.(x), t)
const card = (t, s) => page.evaluate((a) => window.__card?.(a[0], a[1]), [t, s])

await page.goto(BASE, { waitUntil: 'networkidle' })

// Inject the caption + title-card overlay system (persists across client-side nav).
await page.evaluate(() => {
  const bar = document.createElement('div')
  bar.id = '__cap'
  Object.assign(bar.style, {
    position: 'fixed', left: '50%', bottom: '54px', transform: 'translateX(-50%)', zIndex: '2147483647',
    padding: '11px 22px', borderRadius: '9999px', background: 'rgba(10,10,15,0.82)', color: '#fff',
    font: '600 16px Inter, system-ui, sans-serif', backdropFilter: 'blur(8px)', boxShadow: '0 10px 34px rgba(0,0,0,.45)',
    opacity: '0', transition: 'opacity .4s ease', pointerEvents: 'none', border: '1px solid rgba(255,255,255,.14)', whiteSpace: 'nowrap',
  })
  document.body.appendChild(bar)
  const c = document.createElement('div')
  c.id = '__card'
  Object.assign(c.style, {
    position: 'fixed', inset: '0', zIndex: '2147483646', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: '16px', background: '#0B0B0F',
    opacity: '0', transition: 'opacity .5s ease', pointerEvents: 'none',
  })
  c.innerHTML = '<div id="__ct" style="font:700 60px Inter,system-ui;letter-spacing:-1.5px;background:linear-gradient(135deg,#818cf8,#22d3ee);-webkit-background-clip:text;background-clip:text;color:transparent"></div><div id="__cs" style="font:500 21px Inter,system-ui;color:#a1a1aa"></div>'
  document.body.appendChild(c)
  window.__cap = (t) => { const b = document.getElementById('__cap'); b.textContent = t || ''; b.style.opacity = t ? '1' : '0' }
  window.__card = (t, s) => { const k = document.getElementById('__card'); document.getElementById('__ct').textContent = t || ''; document.getElementById('__cs').textContent = s || ''; k.style.opacity = (t || s) ? '1' : '0' }
})

// Dark mode
if (!(await page.evaluate(() => document.documentElement.classList.contains('dark')))) {
  await page.getByRole('button', { name: 'Toggle theme' }).click()
  await hold(400)
}

log('● recording…')
// — Intro card —
await card('BlackBox', 'QA that knows when to ask for help.')
await hold(3200)
await card('', '')
await hold(400)

// — Create a project —
await cap('Point BlackBox at a product')
await page.getByRole('button', { name: 'New project' }).first().click()
await hold(700)
await page.getByLabel('Project name').fill('Acme Store — release check')
await hold(600)
await page.getByRole('button', { name: 'Create project' }).click()
await page.waitForURL(/\/setup/, { timeout: 8000 })
await hold(1100)

// — Setup → discovery —
await cap('Credentials stay encrypted — or test the public flows')
await hold(1600)
await page.getByRole('button', { name: 'Start discovery' }).click()
await page.waitForURL(/\/discovery/, { timeout: 8000 })
await cap('Opus explores the app and finds what to test')
await page.getByRole('button', { name: 'Generate test plan' }).waitFor({ timeout: 25000 })
await hold(1400)

// — Generate → board —
await page.getByRole('button', { name: 'Generate test plan' }).click()
await page.waitForURL(/\/board/, { timeout: 12000 })
await cap('A test plan — AI agents and humans on one board')
await hold(2400)

// — Run → live theater —
await cap('Run the AI agents in a real browser')
await page.getByRole('button', { name: /Run AI agents/ }).click()
await page.getByText('Live run').first().waitFor({ timeout: 8000 })
await hold(800)
await cap('It clicks, types, and grades its own work — live')
log('  theater open')
await hold(2600)

// — The money shot: in-run human-in-the-loop —
await page.getByText(/needs your input/i).first().waitFor({ timeout: 90000 })
await cap('A judgment call — so the agent pauses and asks a human, live')
log('  HITL pause — holding')
await hold(5200)

const reply = page.getByRole('textbox')
if (await reply.count()) {
  await reply.first().click()
  await reply.first().type('Too terse — rejecting. The confirmation should name what they signed up for.', { delay: 26 })
  await hold(700)
}
await cap('You decide in one line — then the run resumes')
await page.getByRole('button', { name: 'Not acceptable — fail' }).click()
log('  resolved → fail')
await hold(3600)

// — Report —
const close = page.getByRole('button', { name: /close/i })
if (await close.count()) await close.first().click().catch(() => {})
await hold(500)
await page.getByRole('link', { name: 'Report' }).click().catch(() => {})
await page.waitForURL(/\/report/, { timeout: 6000 }).catch(() => {})
await cap('A trustworthy report + full audit trail')
await hold(3200)
await cap('')

// — Outro card —
await card('BlackBox', 'QA that knows when to ask for help.')
await hold(3000)

await ctx.close()
await browser.close()

const files = (await readdir(OUT)).filter((f) => f.endsWith('.webm'))
const latest = files.sort().at(-1)
if (latest) {
  await rename(OUT + latest, OUT + 'blackbox-demo.webm')
  log('✓ saved: scripts/recordings/blackbox-demo.webm')
} else log('✗ no video produced')
