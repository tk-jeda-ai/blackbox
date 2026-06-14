import { chromium } from "playwright-core";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXEC =
  process.env.HOME +
  "/Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
const INDEX = "file://" + path.join(__dirname, "index.html");

const errors = [];
const browser = await chromium.launch({ executablePath: EXEC, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));

await page.goto(INDEX, { waitUntil: "load" });

const dur = await page.evaluate(() => window.__DURATION_MS);
console.log("DURATION_MS =", dur);

// Screenshot helper at a given elapsed ms
async function shotAt(ms, name) {
  // We re-navigate with speed so timings align; simplest: just sleep from load.
  await page.waitForTimeout(ms);
  await page.screenshot({ path: path.join(__dirname, name) });
  console.log("shot", name, "@", ms, "ms");
}

// Fresh load for deterministic screenshots
async function captureScene(targetMs, name) {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  await p.goto(INDEX, { waitUntil: "load" });
  await p.waitForTimeout(targetMs);
  await p.screenshot({ path: path.join(__dirname, name) });
  await p.close();
  console.log("captured", name, "@", targetMs, "ms");
}

// scene start offsets: 1:0,2:5000,3:13000,4:20000,5:28000,6:35000,7:40000,8:45000,9:53000,12:73000
await captureScene(2300, "verify-splash.png");        // mid splash
await captureScene(57000, "verify-moneyshot.png");    // scene 9 hold (53000+4000)
await captureScene(76000, "verify-benefits.png");     // scene 12 (73000+3000)

// wait for done on the original page
const start = Date.now();
const timeout = dur + 3000;
let done = false;
while (Date.now() - start < timeout) {
  done = await page.evaluate(() => window.__DONE === true);
  if (done) break;
  await page.waitForTimeout(250);
}

console.log("__DONE =", done);
console.log("CONSOLE_ERRORS =", errors.length);
if (errors.length) console.log(JSON.stringify(errors, null, 2));

await browser.close();
process.exit(errors.length === 0 && done ? 0 : 1);
