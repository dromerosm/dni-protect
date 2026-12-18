// Builds dist/: one self-contained index.html (CSS and JS inlined, CSP pinned to
// their SHA-256 hashes) plus the _headers file Cloudflare applies to it.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');
const js = readFileSync('src/app.js', 'utf8');
const tpl = readFileSync('src/index.html', 'utf8');
// HEIC decoder: the upstream libheif-js wasm bundle, inlined byte for byte.
// The version is pinned in package.json and package-lock.json.
const heifPkg = JSON.parse(readFileSync('node_modules/libheif-js/package.json', 'utf8'));
export const heifVersion = heifPkg.version;
const heif = readFileSync('node_modules/libheif-js/libheif-wasm/libheif-bundle.js', 'utf8');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

export const csp = [
  "default-src 'none'",
  // 'wasm-unsafe-eval' lets the page compile WebAssembly (the HEIC decoder).
  // It does not allow eval() or new Function().
  `script-src ${hash(heif)} ${hash(js)} 'wasm-unsafe-eval'`,
  `style-src ${hash(css)}`,
  'img-src data: blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const html = tpl
  .replace('{{CSP}}', () => csp)
  .replace('{{STYLE}}', () => css)
  .replaceAll('{{HEIF_VERSION}}', () => heifVersion)
  .replace('{{HEIF}}', () => heif)
  .replace('{{SCRIPT}}', () => js);

// Headers only reach the hosted copy; the meta CSP above also protects the
// downloaded file. frame-ancestors and sandbox only work as a header. The
// sandbox (no allow-same-origin) gives the page an opaque origin, so the
// browser refuses it cookies, localStorage, sessionStorage, IndexedDB and the
// Cache API. allow-downloads keeps the PDF/JPG and offline-copy downloads.
const headers = `/proteger-dni
  ! Content-Type
  Content-Type: application/octet-stream
  Content-Disposition: attachment; filename="proteger-dni.html"
  Cache-Control: no-transform

/*
  Content-Security-Policy: ${csp}; frame-ancestors 'none'; sandbox allow-scripts allow-downloads
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), bluetooth=(), payment=()
  X-Robots-Tag: noindex
`;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
writeFileSync('dist/index.html', html);
// The offline copy: the same bytes, served as a download (not text/html), so
// no edge feature can rewrite or inject into it. Its SHA-256 is printed below
// so anyone can compare the file they downloaded with a local build.
writeFileSync('dist/proteger-dni', html);
writeFileSync('dist/_headers', headers);
writeFileSync('dist/robots.txt', 'User-agent: *\nDisallow: /\n');
console.log(`dist/index.html ${Buffer.byteLength(html)} bytes, sha256 ${createHash('sha256').update(html).digest('hex')}`);
