// Local dev/test server that mimics Vercel: static files from /public, functions from /api.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pub = join(root, 'public');
const vercel = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
const globalHeaders = vercel.headers[0].headers;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ino': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

function wrapRes(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); return res; };
  return res;
}

export function createServer() {
  return http.createServer(async (req, res) => {
    for (const h of globalHeaders) res.setHeader(h.key, h.value);
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z]/g, '');
      let mod;
      try { mod = await import(join(root, 'api', `${name}.js`)); } catch { res.statusCode = 404; return res.end('not found'); }
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 4.5 * 1024 * 1024) { res.statusCode = 413; return res.end('too large'); } chunks.push(c); }
      const raw = Buffer.concat(chunks).toString('utf8');
      try { req.body = raw && /json/.test(req.headers['content-type'] || '') ? JSON.parse(raw) : raw || undefined; } catch { req.body = undefined; }
      req.query = Object.fromEntries(url.searchParams);
      try { await mod.default(req, wrapRes(res)); } catch (e) { console.error(e); if (!res.headersSent) { res.statusCode = 500; res.end('error'); } }
      return;
    }
    let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p.endsWith('/')) p += 'index.html';
    const file = join(pub, p);
    if (!file.startsWith(pub)) { res.statusCode = 403; return res.end(); }
    try {
      const st = await stat(file);
      if (!st.isFile()) throw new Error();
      res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.statusCode = 404; res.end('not found'); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => console.log(`Pedia Pulse dev → http://localhost:${port}`));
}
