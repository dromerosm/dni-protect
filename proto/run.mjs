// Drives the prototype in headless Chromium: loads a photo, waits for the
// detection, saves both canvases as PNG and prints the metrics. Optional:
// --side front|back, --profile <name>, --synth <n> for the synthetic test.
// Usage: node proto/run.mjs <photo> <outdir> [--side back] [--synth 35]
import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

const [photo, outDir, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
const url = process.env.PROTO_URL || 'http://localhost:8791/';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
const requests = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
page.on('request', (r) => { if (!/^(data|blob):/.test(r.url())) requests.push(r.url()); });
const t0 = Date.now();
await page.goto(url);
try {
  await page.waitForFunction(() => window.__proto && window.__proto.ready, null, { timeout: 120000 });
} catch (e) {
  console.log(JSON.stringify({ notReady: true, errors, status: await page.textContent('#status').catch(() => 'unresponsive') }, null, 2));
  process.exit(1);
}
const loadMs = Date.now() - t0;
await page.selectOption('#side', opt('side', 'front'));
await page.selectOption('#profile', opt('profile', 'other'));
await page.setInputFiles('#file', photo);
await page.waitForFunction(() => document.getElementById('metrics').textContent.length > 0, null, { timeout: 60000 });
if (opt('quad')) await page.evaluate((v) => { const n = v.split(',').map(Number); window.__proto.state.quad = [0, 1, 2, 3].map((i) => ({ x: n[i * 2], y: n[i * 2 + 1] })); window.__proto.state.flipped = false; window.__proto.render(); }, opt('quad'));
if (opt('card')) await page.evaluate((i) => window.__proto.useCard(i), Number(opt('card')));
if (opt('flip')) await page.evaluate(() => { window.__proto.state.flipped = !window.__proto.state.flipped; window.__proto.render(); });
for (const id of ['out', 'flat']) {
  const data = await page.evaluate((id) => document.getElementById(id).toDataURL('image/png'), id);
  writeFileSync(`${outDir}/${id}.png`, Buffer.from(data.split(',')[1], 'base64'));
}
const result = { orient: opt('quad') ? await page.evaluate((side) => window.__proto.orientCheck(side), opt('side', 'front')) : null, cards: await page.evaluate(() => window.__proto.state.cards), rejected: await page.evaluate(() => window.__proto.state.rejected), loadMs, status: await page.textContent('#status'), metrics: await page.textContent('#metrics'), errors, requests };
if (opt('shot')) {
  for (const i of opt('shot').split(',').map(Number)) {
    const r = await page.evaluate((i) => window.__proto.synthShot(i, 7), i);
    writeFileSync(`${outDir}/shot-${i}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'));
    console.error(i, JSON.stringify({ cards: r.cards, rejected: r.rejected.slice(0, 4) }));
  }
}
const n = Number(opt('synth', 0));
if (n) result.synth = await page.evaluate((n) => { try { return window.__proto.synthTest(n, 7); } catch (e) { const cv = window.cv; return { error: typeof e === 'number' && cv.exceptionFromPtr ? cv.exceptionFromPtr(e).msg : String(e && (e.stack || e.message || e.name) || e) }; } }, n);
console.log(JSON.stringify(result, null, 2));
await browser.close();
