// Builds dist/: one self-contained index.html (CSS and JS inlined, CSP pinned to
// their SHA-256 hashes) plus the _headers file Cloudflare applies to it.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');
// The page's own code: the image toolkit, the card finder, then the app. One
// inline script, so the CSP pins it with a single hash. test/audit.mjs joins
// the same files in the same order.
export const sources = ['src/vision.js', 'src/card.js', 'src/app.js'];
const js = sources.map((f) => readFileSync(f, 'utf8')).join('\n');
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

// Structured data for search engines. It is a JSON data block: browsers never
// run it, so the CSP does not need to allow it.
export const site = 'https://dni-protect.crafted4ai.com/';
const jsonld = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Proteger DNI',
  url: site,
  inLanguage: 'es',
  description: 'Prepara una copia de tu DNI antes de enviarla: endereza la foto, pásala a escala de grises, tapa los números que sobran y añade marca de agua. Todo en tu navegador, gratis y sin subir nada.',
  applicationCategory: 'UtilitiesApplication',
  operatingSystem: 'Any (web browser)',
  browserRequirements: 'Requires JavaScript',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  image: site + 'og-image.png',
  publisher: { '@type': 'Person', name: 'Crafted4AI', url: 'https://crafted4ai.com/' },
});

const html = tpl
  .replace('{{CSP}}', () => csp)
  .replace('{{JSONLD}}', () => jsonld)
  .replace('{{STYLE}}', () => css)
  .replaceAll('{{HEIF_VERSION}}', () => heifVersion)
  .replace('{{HEIF}}', () => heif)
  .replace('{{SCRIPT}}', () => js);

// Headers only reach the hosted copy; the meta CSP above also protects the
// downloaded file. frame-ancestors only works as a header.
// No CSP sandbox: it gives the page an opaque origin, so downloads become
// blob:null/... URLs and browsers drop the file name (the PDF was saved as
// "null"). Cookies and storage stay unused because the code never touches
// them, which test/audit.mjs checks.
const headers = `/proteger-dni
  ! Content-Type
  Content-Type: application/octet-stream
  Content-Disposition: attachment; filename="proteger-dni.html"
  Cache-Control: no-transform
  X-Robots-Tag: noindex

/*
  Content-Security-Policy: ${csp}; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), bluetooth=(), payment=()
`;

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist');
writeFileSync('dist/index.html', html);
// The offline copy: the same bytes, served as a download (not text/html), so
// no edge feature can rewrite or inject into it. Its SHA-256 is printed below
// so anyone can compare the file they downloaded with a local build.
writeFileSync('dist/proteger-dni', html);
writeFileSync('dist/_headers', headers);
// Search engines may index the page itself; the offline copy is the same
// content, so it stays out (X-Robots-Tag above and Disallow here).
writeFileSync('dist/robots.txt', `User-agent: *\nDisallow: /proteger-dni\n\nSitemap: ${site}sitemap.xml\n`);
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${site}</loc></url>\n</urlset>\n`);
copyFileSync('assets/og-image.png', 'dist/og-image.png');
console.log(`dist/index.html ${Buffer.byteLength(html)} bytes, sha256 ${createHash('sha256').update(html).digest('hex')}`);
