// Builds the auto-redact prototype into proto/dist/: one HTML file with
// vision.js and proto.js inlined, under the same CSP as the real page. It is a
// prototype: it is not deployed and the main build ignores it.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), 'utf8');
// vision.js defines the global Vision used by proto.js: one script.
const js = `${read('vision.js')}\n${read('proto.js')}`;
const css = read('proto.css');
const tpl = read('index.html');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

// The same policy as the real page, minus 'wasm-unsafe-eval': plain JS
// needs neither eval nor WebAssembly.
const csp = [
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

mkdirSync(new URL('dist/', dir), { recursive: true });
writeFileSync(new URL('dist/index.html', dir), html);
writeFileSync(new URL('dist/_headers', dir), `/*\n  Content-Security-Policy: ${csp}; frame-ancestors 'none'\n  Referrer-Policy: no-referrer\n`);
console.log(`proto/dist/index.html ${(Buffer.byteLength(html) / 1e3).toFixed(0)} kB`);
