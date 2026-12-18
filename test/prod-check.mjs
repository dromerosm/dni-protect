// Checks the live site against this checkout's build. Run `npm run build`
// first (the scheduled workflow does). It fails if production serves a page
// other than the one built here, sets a cookie, loosens the CSP, or lets
// Cloudflare features that add requests back in.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const base = process.env.PROD_URL || 'https://dni-protect.crafted4ai.com';
const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const failures = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failures.push(msg); };

const built = await readFile(new URL('../dist/proteger-dni', import.meta.url));
const builtPage = await readFile(new URL('../dist/index.html', import.meta.url));
const headersFile = await readFile(new URL('../dist/_headers', import.meta.url), 'utf8');
const expectedCsp = headersFile.match(/^\/\*\n(?:.*\n)*?\s+Content-Security-Policy: (.+)$/m)[1].trim();

const get = (path) => fetch(base + path, { headers: { 'user-agent': ua }, redirect: 'manual' });

const page = await get('/');
check(page.status === 200, `GET / returns 200 (got ${page.status})`);
check(page.headers.get('content-security-policy') === expectedCsp, 'GET / sends the CSP from this build');
check(!page.headers.get('set-cookie'), 'GET / sets no cookie');
for (const h of ['speculation-rules', 'nel', 'report-to']) check(!page.headers.get(h), `GET / has no ${h} header`);
const html = Buffer.from(await page.arrayBuffer());
check(!html.includes('cloudflareinsights'), 'no Web Analytics beacon in the page');
// Cloudflare's zone-wide JavaScript Detections add one inline <script> right
// before </body> (the CSP blocks it). Remove that block only, then the page
// must be byte-identical to the build: any other change fails.
const jsd = /<script>\(function\(\)\{[^<]*\/cdn-cgi\/challenge-platform\/[^<]*<\/script><\/body>/;
const served = Buffer.from(html.toString('latin1').replace(jsd, '</body>'), 'latin1');
check(served.equals(builtPage), `GET / is the built page, apart from Cloudflare's bot script (live ${sha(served).slice(0, 12)}, built ${sha(builtPage).slice(0, 12)})`);

const offline = await get('/proteger-dni');
check(offline.status === 200, `GET /proteger-dni returns 200 (got ${offline.status})`);
check(offline.headers.get('content-disposition') === 'attachment; filename="proteger-dni.html"', '/proteger-dni is served as a download');
check(!offline.headers.get('set-cookie'), '/proteger-dni sets no cookie');
const live = Buffer.from(await offline.arrayBuffer());
check(sha(live) === sha(built), `offline copy matches this build (live ${sha(live).slice(0, 12)}, built ${sha(built).slice(0, 12)})`);

check(!page.headers.get('x-robots-tag'), 'GET / may be indexed (no X-Robots-Tag)');
check(offline.headers.get('x-robots-tag') === 'noindex', '/proteger-dni is noindex');
const builtImg = await readFile(new URL('../dist/og-image.png', import.meta.url));
const img = await get('/og-image.png');
const liveImg = Buffer.from(await img.arrayBuffer());
check(img.status === 200 && img.headers.get('content-type') === 'image/png' && liveImg.equals(builtImg), 'og-image.png is served and matches this build');
for (const f of ['robots.txt', 'sitemap.xml']) {
  const r = await get('/' + f);
  check(r.status === 200 && (await r.text()) === (await readFile(new URL('../dist/' + f, import.meta.url), 'utf8')), `${f} matches this build`);
}
const missing = await get('/does-not-exist');
check(missing.status === 404, `unknown path returns 404 (got ${missing.status})`);

if (failures.length) { console.error(`\n${failures.length} check(s) failed`); process.exit(1); }
console.log('\nproduction matches this build');
