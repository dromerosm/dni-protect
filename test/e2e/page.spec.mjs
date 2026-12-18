// Browser tests for the built page. They check the promises the page makes
// (no network, nothing stored) and the main flow, in Chromium, Firefox and
// WebKit, with the production headers.
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Draw a synthetic "card" tilted by `deg` in the page and return it as JPEG
// bytes. A red square marks a spot that a box must keep hidden.
async function syntheticCard(page, deg) {
  const b64 = await page.evaluate(async (deg) => {
    const c = document.createElement('canvas');
    c.width = 2400; c.height = 1600;
    const x = c.getContext('2d');
    x.fillStyle = '#6b5a48'; x.fillRect(0, 0, 2400, 1600);
    x.save(); x.translate(1200, 800); x.rotate((deg * Math.PI) / 180);
    x.fillStyle = '#e6eef5'; x.fillRect(-900, -560, 1800, 1120);
    x.fillStyle = '#000'; x.font = 'bold 60px sans-serif';
    for (let i = 0; i < 5; i++) x.fillText('LINEA DE TEXTO DE PRUEBA ' + i, -700, -300 + i * 140);
    x.fillStyle = '#ff0000'; x.fillRect(500, -480, 200, 120);
    x.restore();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }, deg);
  return Buffer.from(b64, 'base64');
}

// Track every request after the page itself: the page must make none.
function trackRequests(page) {
  const seen = [];
  page.on('request', (r) => { if (!/^(data|blob):/.test(r.url())) seen.push(r.url()); });
  return seen;
}

async function load(page, side, deg) {
  await page.locator(`#file-${side}`).setInputFiles({ name: `card-${side}.jpg`, mimeType: 'image/jpeg', buffer: await syntheticCard(page, deg) });
  await expect(page.locator(`#hint-${side}`)).toHaveText(`card-${side}.jpg`);
}

async function drawBox(page, x0, y0, x1, y1) {
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const box = await page.locator('#preview').boundingBox();
  await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 5 });
  await page.mouse.up();
}

const redPixels = (page) => page.evaluate(() => {
  const c = document.getElementById('preview');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 140 && d[i] - d[i + 1] > 70 && d[i] - d[i + 2] > 70) n++;
  return n;
});

test('serves the page with the locked-down CSP and makes no requests', async ({ page }) => {
  const requests = trackRequests(page);
  const res = await page.goto('/');
  const csp = res.headers()['content-security-policy'];
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("form-action 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain('sandbox');
  expect(res.headers()['set-cookie']).toBeUndefined();
  await expect(page.locator('#netCount')).toHaveText('0');
  expect(requests).toEqual([new URL('/', page.url()).href]);
});

test('the browser blocks any attempt to send data', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    try { await fetch('/robots.txt'); return 'sent'; } catch { return 'blocked'; }
  });
  expect(result).toBe('blocked');
  await expect(page.locator('#blockedCount')).not.toHaveText('0');
});

test('straightens, redacts and exports files with the right names', async ({ page }) => {
  const requests = trackRequests(page);
  await page.goto('/');
  await load(page, 'front', 4);
  await expect(page.locator('#fine-val')).toHaveText('-4.0°');
  await load(page, 'back', -2.5);
  await expect(page.locator('#fine-val')).toHaveText('+2.5°');

  await page.locator('#tab-front').click();
  await drawBox(page, 0.3, 0.4, 0.6, 0.5);
  await expect(page.locator('#undo')).toBeEnabled();

  const [pdf] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-pdf').click()]);
  expect(pdf.suggestedFilename()).toMatch(/^DNI-protegido-\d{4}-\d{2}\.pdf$/);
  const pdfBytes = await readFile(await pdf.path());
  const pdfText = pdfBytes.toString('latin1');
  expect(pdfText.startsWith('%PDF-')).toBe(true);
  expect(pdfText.match(/\/Type \/Page\b/g)).toHaveLength(1); // both sides on one page
  expect(pdfText.match(/\/Subtype \/Image\b/g)).toHaveLength(2);
  expect(pdfText).not.toMatch(/\/(Author|Creator|Producer|Title)\b/);

  const [jpg] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-front').click()]);
  expect(jpg.suggestedFilename()).toMatch(/^DNI-protegido-anverso-\d{4}-\d{2}\.jpg$/);
  const jpgBytes = await readFile(await jpg.path());
  expect(jpgBytes[0]).toBe(0xff);
  expect(jpgBytes[1]).toBe(0xd8);
  expect(jpgBytes.includes(Buffer.from('Exif'))).toBe(false);
  // No metadata segments (APP1-APP15, COM) before the image data, in any browser.
  for (let i = 2; jpgBytes[i] === 0xff && jpgBytes[i + 1] !== 0xda; i += 2 + jpgBytes.readUInt16BE(i + 2)) {
    const m = jpgBytes[i + 1];
    expect((m >= 0xe1 && m <= 0xef) || m === 0xfe, `metadata segment 0x${m.toString(16)}`).toBe(false);
  }
  expect(pdfBytes.includes(Buffer.from('Exif'))).toBe(false);

  expect(requests).toEqual([new URL('/', page.url()).href]);
});

test('a box keeps covering its area at every angle', async ({ page }) => {
  await page.goto('/');
  await load(page, 'front', 0);   // the editor appears once a photo is loaded
  await page.locator('#gray').uncheck();
  for (const id of ['#wm-purpose', '#wm-recipient', '#wm-date']) await page.locator(id).fill('');
  const visible = await redPixels(page);
  expect(visible).toBeGreaterThan(1000);
  // The red square sits at about x 0.71-0.79, y 0.20-0.28 of the frame.
  await drawBox(page, 0.69, 0.18, 0.81, 0.30);
  expect(await redPixels(page)).toBe(0);
  for (const deg of ['5', '-12', '20', '0']) {
    await page.locator('#fine').fill(deg);
    expect(await redPixels(page), `angle ${deg}`).toBe(0);
  }
  await page.locator('#auto-straight').click();
  expect(await redPixels(page)).toBe(0);
});

test('stores nothing in the browser', async ({ page, context }) => {
  await page.goto('/');
  await load(page, 'front', 3);
  await page.locator('#lang').click();
  await expect(page.locator('h1')).toHaveText('Protect your ID card');
  expect(await context.cookies()).toEqual([]);
  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: indexedDB.databases ? (await indexedDB.databases()).length : 0,
    caches: (await caches.keys()).length,
    workers: (await navigator.serviceWorker?.getRegistrations?.() ?? []).length,
  }));
  expect(stored).toEqual({ local: 0, session: 0, idb: 0, caches: 0, workers: 0 });
});

test('the offline copy is the same file, served as a download', async ({ request }) => {
  const page = await request.get('/');
  const offline = await request.get('/proteger-dni');
  expect(offline.headers()['content-disposition']).toBe('attachment; filename="proteger-dni.html"');
  expect(offline.headers()['content-type']).toBe('application/octet-stream');
  expect(Buffer.compare(await offline.body(), await page.body())).toBe(0);
});

test('search engines may index the page, but not the offline copy', async ({ page, request }) => {
  const res = await request.get('/');
  expect(res.headers()['x-robots-tag']).toBeUndefined();
  expect((await request.get('/proteger-dni')).headers()['x-robots-tag']).toBe('noindex');
  await page.goto('/');
  expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe('https://dni-protect.crafted4ai.com/');
  expect(await page.locator('html').getAttribute('lang')).toBe('es');
  expect(await page.locator('meta[name="robots"]').count()).toBe(0);
  expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toBe('https://dni-protect.crafted4ai.com/og-image.png');
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld['@type']).toBe('WebApplication');
  expect(ld.inLanguage).toBe('es');
  const img = await request.get('/og-image.png');
  expect(img.headers()['content-type']).toBe('image/png');
  expect((await img.body()).length).toBeGreaterThan(10000);
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /proteger-dni');
  expect(await (await request.get('/sitemap.xml')).text()).toContain('<loc>https://dni-protect.crafted4ai.com/</loc>');
});

test('recipient profiles set colour, watermark and what to cover', async ({ page }) => {
  const requests = trackRequests(page);
  await page.goto('/');
  await expect(page.locator('#profile-custom')).toHaveAttribute('aria-checked', 'true');
  await load(page, 'front', 0);
  await page.locator('#profile-bank').click();
  await expect(page.locator('#profile-bank')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#gray')).not.toBeChecked();
  await expect(page.locator('#wm-purpose')).toHaveValue('SOLO PARA IDENTIFICACIÓN');
  await expect(page.locator('#wm-opacity')).toHaveValue('20');
  await expect(page.locator('#profile-cover li')).toHaveCount(1);
  await expect(page.locator('#tips-list li')).toHaveCount(1);
  await page.locator('#profile-hotel').click();
  await expect(page.locator('#gray')).toBeChecked();
  await expect(page.locator('#wm-purpose')).toHaveValue('SOLO PARA REGISTRO DE VIAJEROS');
  await expect(page.locator('#profile-keep')).toContainText('Para un hotel, también el número de soporte');
  const links = page.locator('#profile-note a');
  await expect(links).toHaveText(['RD 933/2021', 'art. 5', 'anexo I', 'anexo II']);
  await expect(links.nth(2)).toHaveAttribute('href', 'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai');
  for (const a of await links.all()) {
    await expect(a).toHaveAttribute('rel', 'noreferrer noopener');
    await expect(a).toHaveAttribute('target', '_blank');
  }
  await expect(page.locator('#profile-note')).not.toContainText('](');
  await page.locator('#lang').click();
  await expect(page.locator('#wm-purpose')).toHaveValue('FOR GUEST REGISTRATION ONLY');
  await expect(page.locator('#profile-hotel')).toHaveText('Hotel or car rental');
  await page.locator('#wm-purpose').fill('ONLY FOR ACME');
  await page.locator('#lang').click();
  await expect(page.locator('#wm-purpose')).toHaveValue('ONLY FOR ACME');
  await page.locator('#profile-custom').click();
  await expect(page.locator('#profile-keep')).toBeHidden();
  await expect(page.locator('#profile-note a')).toHaveCount(0);
  await expect(page.locator('#wm-purpose')).toHaveValue('SOLO PARA VALIDACIÓN');
  expect(requests).toEqual([new URL('/', page.url()).href]);
});
