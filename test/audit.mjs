// Privacy audit. Fails (exit 1) if the build could send anything anywhere.
// Run with `npm test` after `npm run build`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };

// The page's own script is these files joined in this order (as build.mjs does).
const sources = ['src/vision.js', 'src/card.js', 'src/app.js'];
const app = readFileSync('src/app.js', 'utf8');
const js = sources.map((f) => readFileSync(f, 'utf8')).join('\n');
const css = readFileSync('src/style.css', 'utf8');
const html = readFileSync('dist/index.html', 'utf8');
const headers = readFileSync('dist/_headers', 'utf8');
const wrangler = readFileSync('wrangler.jsonc', 'utf8');
const heif = readFileSync('node_modules/libheif-js/libheif-wasm/libheif-bundle.js', 'utf8');
const heifPkg = JSON.parse(readFileSync('node_modules/libheif-js/package.json', 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));

// 1. No network-capable API in the code (comments included, on purpose).
const forbidden = [
  /\bfetch\b/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /WebTransport/,
  /RTCPeerConnection/, /RTCDataChannel/, /importScripts/, /\bWorker\s*\(/, /SharedWorker/,
  /serviceWorker/, /window\.open/, /\.submit\s*\(/, /new\s+Image\b/, /\.src\s*=/,
  /postMessage/, /localStorage/, /sessionStorage/, /indexedDB/, /document\.cookie/, /\bcaches\b/,
  /location(\.\w+)?\s*=[^=]/, /location\.(assign|replace|reload)/, /\beval\s*\(/, /new\s+Function/,
  /https?:\/\//, /\bimport\s*\(/,
];
// The only URLs allowed are the legal sources in the SOURCES table of
// src/app.js (checked below), so the patterns run on the code without it.
for (const f of sources) {
  const code = readFileSync(f, 'utf8').replace(/const SOURCES = \{[^}]*\};/, '');
  for (const re of forbidden) check(!re.test(code), `${f} matches forbidden pattern ${re}`);
}
check(!/url\s*\(|@import/.test(css), 'src/style.css loads an external resource');

// 2. The only third-party code is the pinned libheif-js bundle, inlined unchanged.
check(pkg.devDependencies['libheif-js'] === heifPkg.version, 'libheif-js is not pinned to the installed version');
const lockEntry = lock.packages && lock.packages['node_modules/libheif-js'];
check(lockEntry && lockEntry.version === heifPkg.version && /^sha512-/.test(lockEntry.integrity || ''), 'libheif-js missing from package-lock.json or without integrity');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
check((html.match(/<script>/gi) || []).length === 2, 'dist/index.html must have exactly two inline <script> blocks');
// The only other <script> is one JSON-LD data block for search engines. Browsers
// never run data blocks, and it must parse as plain JSON.
const dataBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
check((html.match(/<script/gi) || []).length === 3 && dataBlocks.length === 1, 'dist/index.html must have two code scripts and one JSON-LD block, nothing else');
let ld = null;
try { ld = JSON.parse(dataBlocks[0][1]); } catch { /* reported below */ }
check(ld && ld['@type'] === 'WebApplication' && !/<|\bfunction\b|=>/.test(dataBlocks[0][1]), 'the JSON-LD block is not plain WebApplication data');
check(scripts[0] === heif, 'first <script> is not the unchanged libheif-js bundle');
check(scripts[1] === js, 'second <script> is not src/vision.js + src/card.js + src/app.js');

// 3. The built page (outside the vendor bundle) loads nothing from anywhere.
const own = html.replace(heif, '');
check(!/\ssrc\s*=/.test(own), 'dist/index.html has a src= attribute');
const urls = own.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '').match(/https?:\/\/[^\s"'<>)]+/g) || [];
// Metadata URLs: read by search engines and link previews, never fetched by the page.
const metaLinks = ['https://dni-protect.crafted4ai.com/', 'https://dni-protect.crafted4ai.com/og-image.png', 'https://schema.org'];
const allowedLinks = [...metaLinks, 'https://github.com/catdad-experiments/libheif-js', 'https://github.com/strukturag/libheif', 'https://github.com/dromerosm/dni-protect', 'https://dni-protect.crafted4ai.com/proteger-dni', 'https://crafted4ai.com/'];
// Legal sources cited by the recipient profiles: plain links that open in a new
// tab (so the photo in this tab is not lost) and send no referrer.
const legalLinks = [
  'https://www.boe.es/buscar/act.php?id=BOE-A-2010-6737#a3',
  'https://www.boe.es/buscar/act.php?id=BOE-A-2010-6737#a25',
  'https://www.boe.es/buscar/act.php?id=BOE-A-2014-4742#a6',
  'https://www.boe.es/buscar/act.php?id=BOE-A-2014-4742#a28',
  'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#a5',
  'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai',
  'https://www.boe.es/buscar/act.php?id=BOE-A-2021-17461#ai-2',
  'https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807',
];
allowedLinks.push(...legalLinks);
// They live in the SOURCES table of src/app.js, and the one function that turns
// them into links must set rel and target. Nothing else may use them.
const sourcesBlock = (app.match(/const SOURCES = \{([^}]*)\};/) || [])[1] || '';
const sourceUrls = [...sourcesBlock.matchAll(/'(https:[^']+)'/g)].map((m) => m[1]);
check(JSON.stringify(sourceUrls) === JSON.stringify(legalLinks), 'SOURCES in src/app.js is not exactly the list of legal links');
check(/function sourceLink\(text, key\) \{\s*const a = document\.createElement\('a'\);\s*a\.href = SOURCES\[key\];\s*a\.rel = 'noreferrer noopener';\s*a\.target = '_blank';/.test(app), 'sourceLink() does not build a noreferrer link that opens in a new tab');
check((js.match(/SOURCES\[/g) || []).length === 2, 'SOURCES is read outside setLinkedText() and sourceLink()');
for (const u of legalLinks) check((own.split(`'${u}'`).length - 1) === 1 && (own.split(u).length - 1) === (own.split(`${u}-`).length - 1) + 1, `legal source ${u} appears outside SOURCES`);
for (const u of urls) check(allowedLinks.includes(u), `dist/index.html references ${u}`);
for (const u of allowedLinks.filter((x) => x.startsWith('https://github.com/'))) check(own.includes(`<a href="${u}" rel="noreferrer noopener"`), `link ${u} is not a plain noreferrer <a>`);
// The hosted page's own URL appears only as text inside <code> (a command to check the download).
// Absolute links to its own host appear only in <link rel="canonical|alternate">
// (read by search engines, never fetched). The icon is an inline data: URL.
check(!/<a [^>]*href="https:\/\/dni-protect/.test(own), 'the page links to its own host with an absolute URL');
for (const m of own.matchAll(/<link ([^>]*)>/g)) check(/^rel="(canonical|alternate)"|^rel="icon" href="data:/.test(m[1]), `unexpected <link ${m[1].slice(0, 80)}>`);
check(!/<form/i.test(html), 'dist/index.html contains a <form>');
check(!/<(iframe|object|embed|link\s+rel=["']?(preload|prefetch|preconnect|dns-prefetch|stylesheet))/i.test(html), 'dist/index.html loads extra resources');

// 4. The CSP blocks every connection and pins the inline code by hash.
const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
check(meta, 'dist/index.html has no meta CSP');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
for (const policy of [meta && meta[1], (headers.match(/Content-Security-Policy: (.+)/) || [])[1]]) {
  check(policy, 'missing CSP');
  if (!policy) continue;
  for (const d of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'"]) {
    check(policy.includes(d), `CSP lacks ${d}`);
  }
  check(policy.includes(`script-src ${hash(heif)} ${hash(js)} 'wasm-unsafe-eval'`), 'CSP script-src is not exactly the two script hashes plus wasm-unsafe-eval');
  check(policy.includes(`style-src ${hash(css)}`), 'CSP style hash does not match src/style.css');
  check(!/unsafe-inline|'unsafe-eval'|unsafe-hashes|\*/.test(policy), 'CSP has a wildcard, unsafe-inline, unsafe-eval or unsafe-hashes');
}
check(headers.includes("frame-ancestors 'none'"), "_headers lacks frame-ancestors 'none'");
// A CSP sandbox gives the page an opaque origin and breaks download file names
// (blob:null/... URLs); keep it out.
check(!/Content-Security-Policy: [^\n]*\bsandbox\b/.test(headers), 'CSP header must not sandbox the page: downloads lose their file name');

// 5. Hosting runs no code: assets only, no Worker script, no bindings.
const cfg = wrangler.replace(/^\s*\/\/.*$/gm, '');
check(!/"main"\s*:/.test(cfg), 'wrangler.jsonc declares a Worker script (main)');
check(!/run_worker_first|"binding"|kv_namespaces|d1_databases|r2_buckets|services|analytics_engine/.test(cfg), 'wrangler.jsonc declares a binding or worker-first routing');
const files = readdirSync('dist').sort();
check(JSON.stringify(files) === JSON.stringify(['_headers', 'index.html', 'og-image.png', 'proteger-dni', 'robots.txt', 'sitemap.xml']), `unexpected files in dist/: ${files}`);
check(readFileSync('dist/og-image.png').subarray(1, 4).toString() === 'PNG', 'dist/og-image.png is not a PNG');
check(readFileSync('dist/proteger-dni', 'utf8') === html, 'the offline copy differs from index.html');
check(/\/proteger-dni\n {2}! Content-Type\n {2}Content-Type: application\/octet-stream\n {2}Content-Disposition: attachment/.test(headers), 'the offline copy is not served as an attachment');

if (fails.length) {
  console.error(`AUDIT FAILED (${fails.length})`);
  for (const f of fails) console.error(` - ${f}`);
  process.exit(1);
}
console.log('audit passed: no network code, CSP blocks all connections, no Worker script');
