// Tiny static server for the end-to-end tests. It serves dist/ with the same
// headers Cloudflare applies from dist/_headers, so the tests run the page
// exactly as it is hosted (CSP header included). Not used in production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

// ROOT lets the auto-redact prototype (proto/dist) reuse this server.
const root = process.env.ROOT ? new URL(process.env.ROOT, `file://${process.cwd()}/`).pathname : new URL('../dist/', import.meta.url).pathname;
const port = Number(process.env.PORT || 8790);

// Parse dist/_headers: "path" lines, then indented "Name: value" lines.
// "! Name" removes a header set by an earlier block.
function parseHeaders(text) {
  const rules = [];
  let cur = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { cur = { path: line.trim(), set: {}, unset: [] }; rules.push(cur); continue; }
    const l = line.trim();
    if (l.startsWith('!')) cur.unset.push(l.slice(1).trim().toLowerCase());
    else { const i = l.indexOf(':'); cur.set[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
  }
  return rules;
}
const matches = (pattern, path) => pattern === path || (pattern.endsWith('*') && path.startsWith(pattern.slice(0, -1)));
const types = { '.png': 'image/png', '.xml': 'application/xml', '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

createServer(async (req, res) => {
  // Read _headers on every request, so a rebuild needs no server restart.
  const rules = parseHeaders(await readFile(join(root, '_headers'), 'utf8'));
  const path = new URL(req.url, 'http://x').pathname;
  const file = path === '/' ? 'index.html' : normalize(path).replace(/^\/+/, '');
  if (file.startsWith('..') || file === '_headers') { res.writeHead(404).end(); return; }
  let body;
  try { body = await readFile(join(root, file)); } catch { res.writeHead(404).end(); return; }
  const headers = { 'content-type': types[extname(file)] || 'application/octet-stream' };
  for (const r of rules.filter((r) => matches(r.path, path))) {
    for (const h of r.unset) delete headers[h];
    Object.assign(headers, r.set);
  }
  res.writeHead(200, headers).end(body);
}).listen(port, () => console.log(`serving dist/ on http://localhost:${port}`));
