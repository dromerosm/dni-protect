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
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

// 1. No network-capable API in the code (comments included, on purpose).
const forbidden = [
  /\bfetch\b/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /WebTransport/,
  /RTCPeerConnection/, /RTCDataChannel/, /importScripts/, /\bWorker\s*\(/, /SharedWorker/,
  /serviceWorker/, /window\.open/, /\.submit\s*\(/, /new\s+Image\b/, /\.src\s*=/,
  /postMessage/, /localStorage/, /sessionStorage/, /indexedDB/, /document\.cookie/, /\bcaches\b/,
  /location(\.\w+)?\s*=[^=]/, /location\.(assign|replace|reload)/, /\beval\s*\(/, /new\s+Function/,
  /https?:\/\//, /\bimport\s*\(/, /WebAssembly\s*\.\w/,
];
// The only URLs allowed are the legal sources in the SOURCES table of
// src/app.js (checked below), so the patterns run on the code without it.
for (const f of sources) {
  const code = readFileSync(f, 'utf8').replace(/const SOURCES = \{[^}]*\};/, '');
  for (const re of forbidden) check(!re.test(code), `${f} matches forbidden pattern ${re}`);
}
check(!/url\s*\(|@import/.test(css), 'src/style.css loads an external resource');

// 2. No third-party code: the page runs only our own script. Nothing from npm
// reaches the page (the dependencies are build and test tools only).
check(!pkg.dependencies, 'package.json has runtime dependencies');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
check((html.match(/<script>/gi) || []).length === 1, 'dist/index.html must have exactly one inline <script> block');
// The only other <script> is one JSON-LD data block for search engines. Browsers
// never run data blocks, and it must parse as plain JSON.
const dataBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
check((html.match(/<script/gi) || []).length === 2 && dataBlocks.length === 1, 'dist/index.html must have one code script and one JSON-LD block, nothing else');
let ld = null;
try { ld = JSON.parse(dataBlocks[0][1]); } catch { /* reported below */ }
check(ld && ld['@type'] === 'WebApplication' && !/<|\bfunction\b|=>/.test(dataBlocks[0][1]), 'the JSON-LD block is not plain WebApplication data');
check(scripts[0] === js, 'the <script> is not src/vision.js + src/card.js + src/app.js');
check(!/WebAssembly\s*\.\w/.test(html), 'dist/index.html uses the WebAssembly API');

// 3. The built page loads nothing from anywhere.
const own = html;
check(!/\ssrc\s*=/.test(own), 'dist/index.html has a src= attribute');
const urls = own.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '').match(/https?:\/\/[^\s"'<>)]+/g) || [];
// Metadata URLs: read by search engines and link previews, never fetched by the page.
const metaLinks = ['https://dni-protect.crafted4ai.com/', 'https://dni-protect.crafted4ai.com/og-image.png', 'https://schema.org'];
const allowedLinks = [...metaLinks, 'https://github.com/dromerosm/dni-protect', 'https://dni-protect.crafted4ai.com/proteger-dni', 'https://crafted4ai.com/'];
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

// 4. The CSP blocks every connection and pins the inline code by hash. It is
// built here on its own, directive by directive, and must match exactly: in
// the <meta> tag (the only protection of the downloaded file) and in the
// header of every hosted page, which adds frame-ancestors.
const hash = (x) => `'sha256-${createHash('sha256').update(x, 'utf8').digest('base64')}'`;
const expectedCsp = [
  "default-src 'none'",
  `script-src ${hash(js)}`,
  `style-src ${hash(css)}`,
  'img-src data: blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');
const metas = [...html.matchAll(/<meta http-equiv="([^"]+)" content="([^"]*)"/gi)];
check(metas.length === 1 && metas[0][1] === 'Content-Security-Policy', 'dist/index.html must have exactly one http-equiv meta, the CSP');
check(metas[0] && metas[0][2] === expectedCsp, 'the meta CSP is not exactly the expected policy');
check(metas[0] && html.indexOf(metas[0][0]) < html.search(/<script|<style|<link/i), 'the meta CSP does not come before every script, style and link');
// The policy only counts if the browser applies it: a real element in the
// <head>, not text inside a comment.
const head = html.slice(0, html.indexOf('</head>'));
check(!/<!--/.test(head), 'the <head> contains an HTML comment');
check(!/<(template|noscript|textarea|xmp|iframe|svg|math)\b/i.test(head), 'the <head> contains an element whose content the browser does not apply');
check(metas[0] && head.includes(metas[0][0]), 'the meta CSP is not in the <head>');
// And it is where the browser reads it first: the document opens with exactly
// these elements, so the policy cannot be text inside another element.
// Only HTML whitespace between them: any other character would be body text
// and close the head before the policy.
const ws = '[ \\t\\n\\f\\r]*';
const opening = new RegExp(`^<!DOCTYPE html>${ws}<html lang="es">${ws}<head>${ws}<meta charset="utf-8">${ws}<meta name="viewport" content="[^"<>]*">${ws}<meta http-equiv="Content-Security-Policy" content="([^"<>]*)">`);
const open = html.match(opening);
check(open && open[1] === expectedCsp, 'the page does not open with the expected meta CSP right after charset and viewport');
// _headers: blocks of "route" followed by indented "Name: value" lines.
const routes = {};
let route = null;
for (const line of headers.split('\n')) {
  if (/^\S/.test(line)) { route = line.trim(); check(!routes[route], `route ${route} appears twice in _headers`); routes[route] = []; continue; }
  if (route && line.trim()) routes[route].push(line.trim());
}
const all = routes['/*'] || [];
const cspHeaders = all.filter((l) => /^Content-Security-Policy:/i.test(l));
check(cspHeaders.length === 1 && cspHeaders[0] === `Content-Security-Policy: ${expectedCsp}; frame-ancestors 'none'`, 'the /* CSP header is not exactly the expected policy plus frame-ancestors');
check(!Object.entries(routes).some(([r, ls]) => r !== '/*' && ls.some((l) => /Content-Security-Policy/i.test(l))), 'a route other than /* sets its own CSP');
for (const h of ['Referrer-Policy: no-referrer', 'X-Content-Type-Options: nosniff', 'Cross-Origin-Opener-Policy: same-origin']) {
  check(all.includes(h), `/* lacks ${h}`);
}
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
