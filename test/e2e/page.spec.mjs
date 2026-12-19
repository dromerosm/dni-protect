// Browser tests for the built page. They check the promises the page makes
// (no network, nothing stored) and the main flow, in Chromium, Firefox and
// WebKit, with the production headers.
import { test, expect } from '@playwright/test';
import { copyFile, readFile, writeFile } from 'node:fs/promises';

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

// A made-up card with the DNI 3.0 front layout: a dark photo block, lines of
// fake text in each field and a red mark inside the CAN box. Turned by `deg`
// on a dark table. No real document or personal data is involved.
async function syntheticDni(page, deg) {
  const b64 = await page.evaluate(async (deg) => {
    const fields = {
      dni: [0.029, 0.87, 0.345, 0.108], name: [0.38, 0.246, 0.2, 0.239], sexNat: [0.385, 0.485, 0.255, 0.08],
      birth: [0.385, 0.574, 0.173, 0.089], support: [0.38, 0.67, 0.175, 0.089], supportLaser: [0.724, 0.12, 0.14, 0.135],
      expiry: [0.563, 0.663, 0.187, 0.096], signature: [0.403, 0.765, 0.339, 0.207], can: [0.791, 0.82, 0.197, 0.119],
    };
    const W = 1500; const H = Math.round(W / (85.6 / 53.98));
    const c = document.createElement('canvas');
    c.width = 2400; c.height = 1600;
    const x = c.getContext('2d');
    x.fillStyle = '#2b2622'; x.fillRect(0, 0, 2400, 1600);
    x.save(); x.translate(1200, 800); x.rotate((deg * Math.PI) / 180); x.translate(-W / 2, -H / 2);
    x.fillStyle = '#dfe7ee'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#4a4f57'; x.fillRect(0.012 * W, 0.157 * H, 0.362 * W, 0.713 * H);   // photo
    x.fillStyle = '#111';
    for (const [fx, fy, fw, fh] of Object.values(fields)) {
      const lh = Math.max(10, fh * H / 3);
      for (let ly = fy * H + lh * 0.3; ly + lh * 0.55 <= (fy + fh) * H; ly += lh) {
        for (let lx = fx * W + 4; lx < (fx + fw) * W - 12; lx += 26) x.fillRect(lx, ly, 18, lh * 0.55);
      }
    }
    x.fillStyle = '#ff0000'; x.fillRect(0.84 * W, 0.86 * H, 0.1 * W, 0.05 * H);
    // A green mark that no profile covers: it must stay visible.
    x.fillStyle = '#00c000'; x.fillRect(0.2 * W, 0.04 * H, 0.06 * W, 0.07 * H);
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

// Puts the active side on the whole photo (rotation straightening), whether
// or not the test card was taken as a card: that depends on the browser's
// fonts and JPEG decoder, so the starting state varies.
async function wholePhoto(page) {
  const whole = page.locator('#whole');
  if (await whole.isVisible() && (await whole.textContent()) === 'Usar la foto entera') await whole.click();
  await expect(page.locator('#fine')).toBeVisible();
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

// Red and green pixels in a downloaded image (JPG bytes), decoded by the
// browser: what the recipient would see, not what the editor shows.
const colours = (page, bytes) => page.evaluate(async (b64) => {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < u.length; i += 1) u[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([u]));
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let red = 0, green = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) red += 1;
    if (d[i + 1] > 120 && d[i] < 90 && d[i + 2] < 90) green += 1;
  }
  return { red, green };
}, bytes.toString('base64'));

async function download(page, id) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(id).click()]);
  return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) };
}

// The JPEG images inside a PDF written by the page.
function pdfImages(pdf) {
  const text = pdf.toString('latin1');
  const out = [];
  for (const m of text.matchAll(/\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)) {
    const start = m.index + m[0].length;
    out.push(pdf.subarray(start, start + Number(m[1])));
  }
  return out;
}

// Colour test setup: no grayscale, no watermark text over the marks.
async function plainColours(page) {
  await page.locator('#gray').uncheck();
  for (const id of ['#wm-purpose', '#wm-recipient', '#wm-date']) await page.locator(id).fill('');
}

// The bounding box of the red mark in the editor, as fractions.
const redBox = (page) => page.evaluate(() => {
  const c = document.getElementById('preview');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y += 1) for (let x = 0; x < c.width; x += 1) {
    const i = (y * c.width + x) * 4;
    if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  return { x0: x0 / c.width, y0: y0 / c.height, x1: x1 / c.width, y1: y1 / c.height };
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
  // This test straightens the whole photo.
  await load(page, 'front', 4);
  await wholePhoto(page);
  await expect(page.locator('#fine-val')).toHaveText('-4.0°');
  await load(page, 'back', -2.5);
  await wholePhoto(page);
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
  await wholePhoto(page);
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

test('finds the card, straightens it by its corners and covers the profile fields', async ({ page }) => {
  const requests = trackRequests(page);
  await page.goto('/');
  await page.locator('#profile-hotel').click();
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 7) });
  await expect(page.locator('#card-status')).toContainText('Tarjeta encontrada: DNI 3.0, anverso');
  await expect(page.locator('#fine')).toBeHidden();
  await page.locator('#gray').uncheck();
  for (const id of ['#wm-purpose', '#wm-recipient', '#wm-date']) await page.locator(id).fill('');
  // The CAN is covered: the red mark inside it is gone.
  expect(await redPixels(page)).toBe(0);
  // The rectified card has the card's shape, landscape.
  const size = await page.evaluate(() => { const c = document.getElementById('preview'); return c.width / c.height; });
  expect(Math.abs(size - 85.6 / 53.98)).toBeLessThan(0.01);
  // The custom profile proposes nothing, so the mark shows again; back to hotel hides it.
  await page.locator('#profile-custom').click();
  await page.locator('#gray').uncheck();
  expect(await redPixels(page)).toBeGreaterThan(1000);
  await page.locator('#profile-hotel').click();
  await page.locator('#gray').uncheck();
  expect(await redPixels(page)).toBe(0);
  // The card was put the right way up: turned 180° by hand, the layout no
  // longer matches it, so the mark shows; turned back, it is covered again.
  await expect(page.locator('#rotate')).toHaveText('Girar 180°');
  await page.locator('#rotate').click();
  expect(await redPixels(page)).toBeGreaterThan(1000);
  await page.locator('#rotate').click();
  expect(await redPixels(page)).toBe(0);
  // The export carries the cover too.
  const [jpg] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-front').click()]);
  expect(jpg.suggestedFilename()).toMatch(/\.jpg$/);
  expect(requests).toEqual([new URL('/', page.url()).href]);
});

test('the corners can be moved with the mouse and the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.locator('#profile-hotel').click();
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, -5) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await page.locator('#corners').click();
  await expect(page.locator('#corners-done')).toBeVisible();
  await expect(page.locator('#undo')).toBeHidden();
  await expect(page.locator('#preview')).toBeFocused();
  await page.keyboard.press('3');
  await expect(page.locator('#corner-live')).toContainText('Esquina inferior derecha');
  const before = await page.locator('#corner-live').textContent();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(page.locator('#corner-live')).not.toHaveText(before);
  await page.keyboard.press('Shift+ArrowRight');
  // Drag the top left corner with the mouse: out by 40 px, then back.
  // The made-up card is 1500 px wide, centred at (1200, 800) of a 2400 x 1600
  // photo and turned -5°, so that corner is computed, not read from the page.
  const a = (-5 * Math.PI) / 180;
  const [hw, hh] = [750, Math.round(1500 / (85.6 / 53.98)) / 2];
  const tl = { x: 1200 + (-hw * Math.cos(a) + hh * Math.sin(a)), y: 800 + (-hw * Math.sin(a) - hh * Math.cos(a)) };
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const box = await page.locator('#preview').boundingBox();
  const at = (p) => [box.x + (p.x / 2400) * box.width, box.y + (p.y / 1600) * box.height];
  await page.mouse.move(...at(tl));
  await page.mouse.down();
  await page.mouse.move(...at({ x: tl.x - 40, y: tl.y - 40 }), { steps: 4 });
  await expect(page.locator('#card-status')).toContainText('Arrastra cada esquina');
  await page.mouse.move(...at(tl), { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#corner-live')).toContainText('Esquina superior izquierda');
  await page.locator('#preview').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#corners-done')).toBeHidden();
  await expect(page.locator('#card-status')).toContainText('DNI 3.0, anverso');
  await page.locator('#gray').uncheck();
  for (const id of ['#wm-purpose', '#wm-recipient', '#wm-date']) await page.locator(id).fill('');
  expect(await redPixels(page)).toBe(0);
});

test('without a card, the corners can be marked by hand', async ({ page }) => {
  await page.goto('/');
  const noise = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 900;
    const x = c.getContext('2d');
    x.fillStyle = '#777'; x.fillRect(0, 0, 1200, 900);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }), 'base64');
  await page.locator('#file-front').setInputFiles({ name: 'plain.png', mimeType: 'image/png', buffer: noise });
  await expect(page.locator('#card-status')).toContainText('No he encontrado la tarjeta');
  await expect(page.locator('#whole')).toBeHidden();
  await expect(page.locator('#fine')).toBeVisible();
  await page.locator('#corners').click();
  await expect(page.locator('#card-status')).toContainText('Arrastra cada esquina');
  await page.locator('#corners-done').click();
  await expect(page.locator('#card-status')).toContainText('No estoy seguro del modelo');
  await expect(page.locator('#whole')).toBeVisible();
});

test('boxes drawn by hand stay on their spot when the card is redone', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 6) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await page.locator('#gray').uncheck();
  for (const id of ['#wm-purpose', '#wm-recipient', '#wm-date']) await page.locator(id).fill('');
  // Custom profile: nothing is covered until the user draws a box on the CAN.
  expect(await redPixels(page)).toBeGreaterThan(1000);
  await drawBox(page, 0.79, 0.81, 0.99, 0.95);
  expect(await redPixels(page)).toBe(0);
  // New corners (moved a little), "Done": the box moves with the card.
  await page.locator('#corners').click();
  await page.keyboard.press('3');
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('#corners-done')).toBeHidden();
  await page.locator('#gray').uncheck();
  expect(await redPixels(page), 'after new corners').toBe(0);
  // Another model, then turned over twice: still covered at every step.
  await page.locator('#model').selectOption('dni4');
  await page.locator('#gray').uncheck();
  expect(await redPixels(page), 'after model change').toBe(0);
  await page.locator('#rotate').click();
  expect(await redPixels(page), 'turned 180°').toBe(0);
  await page.locator('#rotate').click();
  expect(await redPixels(page), 'turned back').toBe(0);
  // To the whole photo and back: the box follows.
  await page.locator('#whole').click();
  await expect(page.locator('#whole')).toHaveText('Usar solo la tarjeta');
  expect(await redPixels(page), 'whole photo').toBe(0);
  await page.locator('#whole').click();
  await expect(page.locator('#whole')).toHaveText('Usar la foto entera');
  expect(await redPixels(page), 'back on the card').toBe(0);
  // A corner pulled in past the box, then out again: the box comes back whole.
  for (const dir of [['ArrowLeft', 'ArrowUp'], ['ArrowRight', 'ArrowDown']]) {
    await page.locator('#corners').click();
    await page.keyboard.press('3');
    for (let i = 0; i < 12; i += 1) for (const k of dir) await page.keyboard.press(`Shift+${k}`);
    await page.keyboard.press('Enter');
    await expect(page.locator('#corners-done')).toBeHidden();
  }
  expect(await redPixels(page), 'corner pulled in and out').toBe(0);
});

test('boxes drawn by hand turn with the whole photo', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 6) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await page.locator('#whole').click();
  await plainColours(page);
  const r = await redBox(page);
  await drawBox(page, r.x0 - 0.02, r.y0 - 0.02, r.x1 + 0.02, r.y1 + 0.02);
  expect(await redPixels(page)).toBe(0);
  for (let turn = 1; turn <= 4; turn += 1) {
    await page.locator('#rotate').click();
    expect(await redPixels(page), `after ${turn * 90}°`).toBe(0);
  }
  // Marking the corners from the whole photo keeps the box too.
  await page.locator('#corners').click();
  await page.keyboard.press('Enter');
  await expect(page.locator('#corners-done')).toBeHidden();
  expect(await redPixels(page), 'on the card').toBe(0);
});

test('the downloaded files carry the boxes, and nothing else is hidden', async ({ page }) => {
  await page.goto('/');
  await page.locator('#profile-hotel').click();
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, -4) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  const jpg = await download(page, '#dl-front');
  const c = await colours(page, jpg.bytes);
  expect(c.red, 'red mark in the JPG').toBe(0);
  expect(c.green, 'control mark in the JPG').toBeGreaterThan(500);
  const pdf = await download(page, '#dl-pdf');
  const images = pdfImages(pdf.bytes);
  expect(images).toHaveLength(1);
  const p = await colours(page, images[0]);
  expect(p.red, 'red mark in the PDF').toBe(0);
  expect(p.green, 'control mark in the PDF').toBeGreaterThan(500);
});

test('a photo that cannot be used leaves the current one as it was', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  await drawBox(page, 0.79, 0.81, 0.99, 0.95);   // the CAN, by hand (Custom profile)
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).red).toBe(0);
  const png = async (w, h) => Buffer.from(await page.evaluate(async ([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').fillRect(0, 0, w, h);
    const b = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());
    let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s);
  }, [w, h]), 'base64');
  const bad = [
    { name: 'thin.png', mimeType: 'image/png', buffer: await png(6000, 1), error: 'demasiado pequeña' },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), error: 'no es una imagen' },
    { name: 'photo.heic', mimeType: 'image/heic', buffer: Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic'), error: 'HEIC no se admiten' },
    { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n'), error: 'Si tienes un PDF' },
    { name: 'page.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<html><script>alert(1)</script>'), error: 'no es una imagen' },
  ];
  for (const f of bad) {
    await page.locator('#file-front').setInputFiles(f);
    await expect(page.locator('#error')).toContainText(f.error);
    await expect(page.locator('#hint-front')).toHaveText('dni.jpg');
    const out = await colours(page, (await download(page, '#dl-front')).bytes);
    expect(out.red, `after ${f.name}`).toBe(0);
    expect(out.green, `after ${f.name}`).toBeGreaterThan(500);
  }
});

test('says what each file will be called, and keeps typed text to itself', async ({ page }) => {
  await page.goto('/');
  await load(page, 'front', 2);
  await page.locator('#wm-recipient').fill('Hotel Sol');
  await expect(page.locator('#save-as')).toContainText('DNI-hotel-sol-');
  for (const id of ['#wm-purpose', '#wm-recipient', '#wm-date']) {
    await expect(page.locator(id)).toHaveAttribute('spellcheck', 'false');
    await expect(page.locator(id)).toHaveAttribute('autocomplete', 'off');
  }
  await page.locator('#profile-hotel').click();
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 2) });
  await expect(page.locator('#card-status')).toContainText('alquiler de coches');
  await expect(page.locator('#card-status')).toContainText('grabado en láser');
});

// Pure black pixels in the editor: the area the boxes cover.
const blackPixels = (page) => page.evaluate(() => {
  const c = document.getElementById('preview');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0) n += 1;
  return n / (c.width * c.height);
});

test('a drawn box does not grow when the picture changes back and forth', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 8) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  await drawBox(page, 0.55, 0.3, 0.75, 0.45);
  const first = await blackPixels(page);
  expect(first).toBeGreaterThan(0.02);
  // Card to a whole photo turned 15° off, and back, several times: each trip
  // through a turned frame would enlarge a box that is only a bounding box.
  for (let i = 0; i < 4; i += 1) {
    await page.locator('#whole').click();
    await page.locator('#fine').fill(String(i % 2 ? -15 : 15));
    await page.locator('#whole').click();
  }
  await page.locator('#gray').uncheck();
  expect(await blackPixels(page)).toBeLessThan(first * 1.05);
});

test('corners that do not make a card change nothing', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  await drawBox(page, 0.79, 0.81, 0.99, 0.95);
  // All four corners pushed to the left edge: a line, not a card.
  await page.locator('#corners').click();
  for (const k of ['1', '2', '3', '4']) {
    await page.keyboard.press(k);
    for (let i = 0; i < 150; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('#error')).toContainText('no forman una tarjeta');
  await expect(page.locator('#corners-done')).toBeVisible();
  // Nothing can be downloaded while the outline shown is not applied.
  await expect(page.locator('#dl-front')).toBeDisabled();
  await expect(page.locator('#dl-pdf')).toBeDisabled();
  await page.locator('#corners-cancel').click();
  await expect(page.locator('#corners-done')).toBeHidden();
  const out = await colours(page, (await download(page, '#dl-front')).bytes);
  expect(out.red).toBe(0);
  expect(out.green).toBeGreaterThan(500);
});

test('a photo that fails while it is prepared changes nothing', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  await drawBox(page, 0.79, 0.81, 0.99, 0.95);
  const next = await syntheticCard(page, 5);
  // The browser fails to read pixels once, in the middle of preparing it.
  await page.evaluate(() => {
    const real = CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData = function (...a) {
      CanvasRenderingContext2D.prototype.getImageData = real;
      throw new Error('simulated failure');
    };
  });
  await page.locator('#file-front').setInputFiles({ name: 'other.jpg', mimeType: 'image/jpeg', buffer: next });
  await expect(page.locator('#error')).toContainText('no es una imagen');
  await expect(page.locator('#hint-front')).toHaveText('dni.jpg');
  const out = await colours(page, (await download(page, '#dl-front')).bytes);
  expect(out.red).toBe(0);
  expect(out.green).toBeGreaterThan(500);
});

test('a box being drawn stays on its side while the other side loads', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  const back = await syntheticCard(page, 2);
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const box = await page.locator('#preview').boundingBox();
  await page.mouse.move(box.x + box.width * 0.79, box.y + box.height * 0.81);
  await page.mouse.down();
  await page.locator('#file-back').setInputFiles({ name: 'back.jpg', mimeType: 'image/jpeg', buffer: back });
  await expect(page.locator('#hint-back')).toHaveText('back.jpg');
  await page.mouse.move(box.x + box.width * 0.99, box.y + box.height * 0.95, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#tab-front')).toHaveAttribute('aria-selected', 'true');
  expect(await redPixels(page)).toBe(0);
});

test('only JPG, PNG and WebP are opened', async ({ page }) => {
  await page.goto('/');
  // A valid BMP the browser could decode: refused by its first bytes.
  // A valid 64×64 BMP, large enough to pass every other check.
  const bmp = Buffer.alloc(54 + 64 * 64 * 3, 0x80);
  bmp.write('BM', 0); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(0, 6); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(64, 18); bmp.writeInt32LE(64, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(0, 30); bmp.writeUInt32LE(64 * 64 * 3, 34);
  bmp.writeUInt32LE(2835, 38); bmp.writeUInt32LE(2835, 42); bmp.writeUInt32LE(0, 46); bmp.writeUInt32LE(0, 50);
  // The browser itself can open it, so only the page's own check refuses it.
  expect(await page.evaluate(async (a) => { const b = await createImageBitmap(new Blob([new Uint8Array(a)])); return b.width; }, [...bmp])).toBe(64);
  await page.locator('#file-front').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: bmp });
  await expect(page.locator('#error')).toContainText('no es una imagen');
  // A WebP card goes through (the file was made once by Chromium).
  await page.locator('#file-front').setInputFiles({ name: 'card.webp', mimeType: 'image/webp', buffer: await readFile('test/fixtures/card.webp') });
  await expect(page.locator('#hint-front')).toHaveText('card.webp');
  await expect(page.locator('#error')).toBeHidden();
  await wholePhoto(page);
  await plainColours(page);
  await drawBox(page, 0.35, 0.3, 0.65, 0.7);
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).red).toBe(0);
});

test('the downloaded offline copy protects itself when opened from disk', async ({ page }, info) => {
  const file = info.outputPath('proteger-dni.html');
  await copyFile('dist/proteger-dni', file);
  // Requests that get past the browser's checks reach the router; a request
  // the CSP blocks never does.
  const requests = [];
  await page.route(/^(?!file:)/, (r) => { requests.push(r.request().url()); return r.abort(); });
  await page.goto(`file://${file}`);
  await expect(page.locator('#offline')).toBeHidden();
  const tried = await page.evaluate(async () => {
    let fetched = 'blocked';
    try { await fetch('https://example.invalid/'); fetched = 'sent'; } catch { /* blocked */ }
    const s = document.createElement('script'); s.textContent = 'window.__ran = 1'; document.body.appendChild(s);
    const img = document.createElement('img'); img.setAttribute('src', 'https://example.invalid/x.png'); document.body.appendChild(img);
    await new Promise((r) => setTimeout(r, 300));
    return { fetched, ran: !!window.__ran };
  });
  expect(tried).toEqual({ fetched: 'blocked', ran: false });
  // The policy the browser applies is exactly the hosted one, minus the
  // header-only frame-ancestors.
  const header = (await readFile('dist/_headers', 'utf8')).match(/Content-Security-Policy: (.+); frame-ancestors 'none'/)[1];
  expect(await page.evaluate(() => document.querySelector('head > meta[http-equiv="Content-Security-Policy"]').content)).toBe(header);
  // The whole flow works from disk: a card in, the CAN covered in the JPG.
  await page.locator('#profile-hotel').click();
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 4) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  const out = await colours(page, (await download(page, '#dl-front')).bytes);
  expect(out.red).toBe(0);
  expect(out.green).toBeGreaterThan(500);
  await expect(page.locator('#blockedCount')).not.toHaveText('0');
  expect(requests).toEqual([]);
  // Inside another page, it refuses photos.
  const wrapper = info.outputPath('wrapper.html');
  await writeFile(wrapper, '<!DOCTYPE html><iframe src="proteger-dni.html" width="800" height="600"></iframe>');
  await page.goto(`file://${wrapper}`);
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('#error')).toContainText('dentro de otra página');
  await expect(frame.locator('#file-front')).toBeDisabled();
});

test('a download keeps what was on screen when its button was pressed', async ({ page }) => {
  await page.goto('/');
  await load(page, 'front', 2);
  await page.locator('#wm-recipient').fill('Hotel Sol');
  // Press the button and change the recipient straight away, before the
  // file is encoded: the file is named after the first one.
  const [d] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => {
    document.getElementById('dl-pdf').click();
    const r = document.getElementById('wm-recipient');
    r.value = 'Otra Empresa';
    r.dispatchEvent(new Event('input', { bubbles: true }));
  })]);
  expect(d.suggestedFilename()).toMatch(/^DNI-hotel-sol-\d{4}-\d{2}\.pdf$/);
});

const greenPixels = (page) => page.evaluate(() => {
  const c = document.getElementById('preview');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] < 80 && d[i + 1] > 150 && d[i + 2] < 80) n += 1;
  return n;
});

test('a new photo on the side being drawn on drops the box and shows the new photo', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  expect(await greenPixels(page)).toBeGreaterThan(100);
  const next = await syntheticCard(page, 2);
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const box = await page.locator('#preview').boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 3 });
  await page.locator('#file-front').setInputFiles({ name: 'other.jpg', mimeType: 'image/jpeg', buffer: next });
  await expect(page.locator('#hint-front')).toHaveText('other.jpg');
  // Before the finger is lifted, the editor already shows the new photo.
  await expect.poll(() => greenPixels(page)).toBe(0);
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 3 });
  await page.mouse.up();
  const drawn = await page.evaluate(() => document.getElementById('undo').disabled);
  expect(drawn).toBe(true);
});

test('an angle that cannot be applied changes nothing', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  await page.locator('#whole').click();
  await drawBox(page, 0.02, 0.02, 0.98, 0.98);
  const angle = await page.locator('#fine').inputValue();
  // The next picture fails to build once.
  await page.evaluate(() => {
    const real = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function () {
      CanvasRenderingContext2D.prototype.drawImage = real;
      throw new Error('simulated failure');
    };
  });
  await page.locator('#fine').fill('12');
  await expect(page.locator('#error')).toContainText('No ha cambiado nada');
  await expect(page.locator('#fine')).toHaveValue(angle);
  const out = await colours(page, (await download(page, '#dl-front')).bytes);
  expect(out.red).toBe(0);
});

test('a drawn box is never lost when the picture changes', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  // Over the green control mark, at the card's top edge.
  await drawBox(page, 0.14, 0.01, 0.33, 0.18);
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).green).toBe(0);
  await page.locator('#whole').click();
  const angle = await page.locator('#fine').inputValue();
  for (const v of ['15', '-15', '20', angle]) {
    await page.locator('#fine').fill(v);
    expect((await colours(page, (await download(page, '#dl-front')).bytes)).green).toBe(0);
    await page.locator('#whole').click();
    expect((await colours(page, (await download(page, '#dl-front')).bytes)).green).toBe(0);
    await page.locator('#whole').click();
  }
});

test('downloads wait until a box being drawn is finished', async ({ page }) => {
  await page.goto('/');
  await load(page, 'front', 2);
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const box = await page.locator('#preview').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6, { steps: 3 });
  await expect(page.locator('#dl-front')).toBeDisabled();
  await expect(page.locator('#dl-pdf')).toBeDisabled();
  await page.mouse.up();
  await expect(page.locator('#dl-front')).toBeEnabled();
});

test('a second finger cannot end the first one\'s box, or switch sides', async ({ page }) => {
  await page.goto('/');
  await load(page, 'front', 2);
  await load(page, 'back', 3);
  await page.locator('#tab-front').click();
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const r = await page.locator('#preview').boundingBox();
  const at = (u, v) => ({ clientX: r.x + r.width * u, clientY: r.y + r.height * v, bubbles: true, isPrimary: false, pointerType: 'touch', button: 0 });
  await page.evaluate(([a, b, c]) => {
    const el = document.getElementById('preview');
    el.dispatchEvent(new PointerEvent('pointerdown', { ...a, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new PointerEvent('pointermove', { ...b, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new PointerEvent('pointerdown', { ...c, pointerId: 2 }));
    el.dispatchEvent(new PointerEvent('pointerup', { ...c, pointerId: 2 }));
  }, [at(0.3, 0.3), at(0.6, 0.6), at(0.8, 0.2)]);
  await expect(page.locator('#dl-front')).toBeDisabled();
  await expect(page.locator('#tab-back')).toBeDisabled();
  await page.evaluate((b) => {
    document.getElementById('preview').dispatchEvent(new PointerEvent('pointerup', { ...b, pointerId: 1, isPrimary: true }));
  }, at(0.6, 0.6));
  await expect(page.locator('#dl-front')).toBeEnabled();
  await expect(page.locator('#undo')).toBeEnabled();
});

test('a box ends where the finger lifts, and an interrupted one is dropped', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const r = await page.locator('#preview').boundingBox();
  const at = (u, v) => ({ clientX: r.x + r.width * u, clientY: r.y + r.height * v, bubbles: true, pointerId: 7, isPrimary: true, button: 0 });
  // Down at one corner of the CAN, a single move part of the way, then the
  // release at the far corner: the whole CAN is covered.
  await page.evaluate(([a, b, c]) => {
    const el = document.getElementById('preview');
    el.dispatchEvent(new PointerEvent('pointerdown', a));
    el.dispatchEvent(new PointerEvent('pointermove', b));
    el.dispatchEvent(new PointerEvent('pointerup', c));
  }, [at(0.79, 0.81), at(0.85, 0.85), at(0.99, 0.95)]);
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).red).toBe(0);
  await page.locator('#undo').click();
  // A cancelled gesture adds nothing, and the picture cannot change under it.
  await page.evaluate(([a, b]) => {
    const el = document.getElementById('preview');
    el.dispatchEvent(new PointerEvent('pointerdown', a));
    el.dispatchEvent(new PointerEvent('pointermove', b));
  }, [at(0.79, 0.81), at(0.99, 0.95)]);
  for (const id of ['#rotate', '#whole', '#corners', '#undo']) await expect(page.locator(id)).toBeDisabled();
  await page.evaluate((b) => document.getElementById('preview').dispatchEvent(new PointerEvent('pointercancel', b)), at(0.99, 0.95));
  await expect(page.locator('#rotate')).toBeEnabled();
  await expect(page.locator('#undo')).toBeDisabled();
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).red).toBeGreaterThan(100);
});

test('profiles cannot change while a box is held, and a failed load stays reported', async ({ page }) => {
  await page.goto('/');
  await page.locator('#profile-hotel').click();
  await load(page, 'front', 2);
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const box = await page.locator('#preview').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 2 });
  await expect(page.locator('#profile-custom')).toBeDisabled();
  await page.mouse.up();
  await expect(page.locator('#profile-custom')).toBeEnabled();
  // A broken replacement, then corners applied on the old photo: the warning stays.
  await page.locator('#file-front').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2]) });
  await expect(page.locator('#error')).toBeVisible();
  const warning = await page.locator('#error').textContent();
  await page.locator('#corners').click();
  await page.locator('#corners-done').click();
  await expect(page.locator('#error')).toHaveText(warning);
});

test('a thin box is kept, and a load warning survives a corner mistake', async ({ page }) => {
  await page.goto('/');
  await page.locator('#file-front').setInputFiles({ name: 'dni.jpg', mimeType: 'image/jpeg', buffer: await syntheticDni(page, 3) });
  await expect(page.locator('#card-status')).toContainText('DNI 3.0');
  await plainColours(page);
  // A box one pixel wide on screen, the whole height of the CAN.
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const r = await page.locator('#preview').boundingBox();
  await page.mouse.move(r.x + r.width * 0.9, r.y + r.height * 0.8);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.9 + 1, r.y + r.height * 0.96, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('#undo')).toBeEnabled();
  // A broken replacement, then corners that do not make a card, then Cancel.
  await page.locator('#file-front').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2]) });
  const warning = await page.locator('#error').textContent();
  expect(warning.length).toBeGreaterThan(5);
  await page.locator('#corners').click();
  for (const k of ['1', '2', '3', '4']) {
    await page.keyboard.press(k);
    for (let i = 0; i < 150; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('#error')).toContainText(warning);
  await expect(page.locator('#error')).toContainText('no forman una tarjeta');
  await page.locator('#corners-cancel').click();
  await expect(page.locator('#error')).toHaveText(warning);
});

test('a box under 3 screen pixels is kept, and each side keeps its own warning', async ({ page }) => {
  await page.goto('/');
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1000;
    const x = c.getContext('2d'); x.fillStyle = '#ddd'; x.fillRect(0, 0, 1600, 1000); x.fillStyle = '#ff0000'; x.fillRect(798, 498, 4, 4);
    const b = await new Promise((r) => c.toBlob(r, 'image/png'));
    const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (const v of u) s += String.fromCharCode(v); return btoa(s);
  });
  await page.locator('#file-front').setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.locator('#hint-front')).toHaveText('small.png');
  await wholePhoto(page);
  await plainColours(page);
  // Control: without a box, the mark survives in the JPG.
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).red).toBeGreaterThan(0);
  await page.locator('#preview').scrollIntoViewIfNeeded();
  const r = await page.locator('#preview').boundingBox();
  // From one corner of the 4x4 mark to the other: under 3 screen pixels.
  expect(r.width).toBeGreaterThan(400);
  await page.mouse.move(r.x + r.width * (798 / 1600), r.y + r.height * (498 / 1000));
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * (802 / 1600), r.y + r.height * (502 / 1000), { steps: 3 });
  await page.mouse.up();
  expect((await colours(page, (await download(page, '#dl-front')).bytes)).red).toBe(0);
  // A failed replacement on the front, then a good back: the front warning stays.
  await page.locator('#file-front').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2]) });
  await expect(page.locator('#error')).toBeVisible();
  const warning = await page.locator('#error').textContent();
  await load(page, 'back', 2);
  await expect(page.locator('#error')).toHaveText(warning);
});
