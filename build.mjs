// Builds dist/: one self-contained index.html (CSS and JS inlined, CSP pinned to
// their SHA-256 hashes) plus the _headers file Cloudflare applies to it.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');
const js = readFileSync('src/app.js', 'utf8');
const tpl = readFileSync('src/index.html', 'utf8');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

export const csp = [
  "default-src 'none'",
  `script-src ${hash(js)}`,
  `style-src ${hash(css)}`,
  'img-src data: blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const html = tpl
  .replace('{{CSP}}', () => csp)
  .replace('{{STYLE}}', () => css)
  .replace('{{SCRIPT}}', () => js);

// Headers only reach the hosted copy; the meta CSP above also protects the
// downloaded file. frame-ancestors only works as a header.
const headers = `/*
  Content-Security-Policy: ${csp}; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), bluetooth=(), payment=()
  X-Robots-Tag: noindex
`;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
writeFileSync('dist/index.html', html);
writeFileSync('dist/_headers', headers);
writeFileSync('dist/robots.txt', 'User-agent: *\nDisallow: /\n');
console.log(`dist/index.html ${Buffer.byteLength(html)} bytes`);
