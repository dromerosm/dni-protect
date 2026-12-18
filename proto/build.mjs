// Builds the auto-redact prototype into proto/dist/: one HTML file with
// OpenCV.js and proto.js inlined, under the same CSP as the real page. It is a
// prototype: it is not deployed and the main build ignores it.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), 'utf8');
const cv = read('vendor/opencv-4.12.0.js');
const js = read('proto.js');
const css = read('proto.css');
const tpl = read('index.html');
const hash = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

// The same policy as the real page. If OpenCV needs more (eval), the page
// shows it, and that is one of the things this prototype has to find out.
const csp = [
  "default-src 'none'",
  // The official opencv.js needs eval (embind builds functions at run time).
  // PROTO_UNSAFE_EVAL=1 allows it in this local prototype only, to keep
  // measuring; the real page would never ship with it.
  `script-src ${hash(cv)} ${hash(js)} 'wasm-unsafe-eval'${process.env.PROTO_UNSAFE_EVAL ? " 'unsafe-eval'" : ''}`,
  `style-src ${hash(css)}`,
  'img-src data: blob:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const html = tpl
  .replace('{{EVAL_NOTE}}', () => (process.env.PROTO_UNSAFE_EVAL ? '<p class="warn">Esta build permite <code>unsafe-eval</code> para que OpenCV funcione. La página real nunca lo permitiría.</p>' : ''))
  .replace('{{CSP}}', () => csp)
  .replace('{{STYLE}}', () => css)
  .replace('{{OPENCV}}', () => cv)
  .replace('{{SCRIPT}}', () => js);

mkdirSync(new URL('dist/', dir), { recursive: true });
writeFileSync(new URL('dist/index.html', dir), html);
writeFileSync(new URL('dist/_headers', dir), `/*\n  Content-Security-Policy: ${csp}; frame-ancestors 'none'\n  Referrer-Policy: no-referrer\n`);
console.log(`proto/dist/index.html ${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB`);
