// Privacy audit. Fails (exit 1) if the build could send anything anywhere.
// Run with `npm test` after `npm run build`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';

const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };

const js = readFileSync('src/app.js', 'utf8');
const css = readFileSync('src/style.css', 'utf8');
const html = readFileSync('dist/index.html', 'utf8');
const headers = readFileSync('dist/_headers', 'utf8');
const wrangler = readFileSync('wrangler.jsonc', 'utf8');

// 1. No network-capable API in the code (comments included, on purpose).
const forbidden = [
  /\bfetch\b/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /WebTransport/,
  /RTCPeerConnection/, /RTCDataChannel/, /importScripts/, /\bWorker\s*\(/, /SharedWorker/,
  /serviceWorker/, /window\.open/, /\.submit\s*\(/, /new\s+Image\b/, /\.src\s*=/,
  /postMessage/, /localStorage/, /sessionStorage/, /indexedDB/, /document\.cookie/, /\bcaches\b/,
  /location(\.\w+)?\s*=[^=]/, /location\.(assign|replace|reload)/, /\beval\s*\(/, /new\s+Function/,
  /https?:\/\//, /\bimport\s*\(/,
];
for (const re of forbidden) check(!re.test(js), `src/app.js matches forbidden pattern ${re}`);
check(!/url\s*\(|@import/.test(css), 'src/style.css loads an external resource');

// 2. The built page loads nothing from anywhere.
check(!/\ssrc\s*=/.test(html), 'dist/index.html has a src= attribute');
check(!/https?:\/\//.test(html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), 'dist/index.html references an http(s) URL');
check((html.match(/<script/g) || []).length === 1, 'dist/index.html must have exactly one inline <script>');
check(!/<form/i.test(html), 'dist/index.html contains a <form>');
check(!/<(iframe|object|embed|link\s+rel=["']?(preload|prefetch|preconnect|dns-prefetch|stylesheet))/i.test(html), 'dist/index.html loads extra resources');

// 3. The CSP blocks every connection and pins the inline code by hash.
const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
check(meta, 'dist/index.html has no meta CSP');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
for (const policy of [meta && meta[1], (headers.match(/Content-Security-Policy: (.+)/) || [])[1]]) {
  check(policy, 'missing CSP');
  if (!policy) continue;
  for (const d of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'"]) {
    check(policy.includes(d), `CSP lacks ${d}`);
  }
  check(policy.includes(`script-src ${hash(js)}`), 'CSP script hash does not match src/app.js');
  check(policy.includes(`style-src ${hash(css)}`), 'CSP style hash does not match src/style.css');
  check(!/unsafe-inline|unsafe-eval|\*/.test(policy.replace(/\/\*/, '')), 'CSP has a wildcard or unsafe-*');
}
check(headers.includes("frame-ancestors 'none'"), "_headers lacks frame-ancestors 'none'");

// 4. Hosting runs no code: assets only, no Worker script, no bindings.
const cfg = wrangler.replace(/^\s*\/\/.*$/gm, '');
check(!/"main"\s*:/.test(cfg), 'wrangler.jsonc declares a Worker script (main)');
check(!/run_worker_first|"binding"|kv_namespaces|d1_databases|r2_buckets|services|analytics_engine/.test(cfg), 'wrangler.jsonc declares a binding or worker-first routing');
const files = readdirSync('dist').sort();
check(JSON.stringify(files) === JSON.stringify(['_headers', 'index.html', 'robots.txt']), `unexpected files in dist/: ${files}`);

if (fails.length) {
  console.error(`AUDIT FAILED (${fails.length})`);
  for (const f of fails) console.error(` - ${f}`);
  process.exit(1);
}
console.log('audit passed: no network code, CSP blocks all connections, no Worker script');
