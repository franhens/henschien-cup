// Servidor local para probar sin Netlify: npm run dev
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handle, initial, ApiError } from '../netlify/lib/core.mjs';

let mem = null;
const store = {
  read: async () => mem,
  update: async (fn) => { const s = structuredClone(mem ?? initial()); const r = fn(s); mem = s; return r; },
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const port = process.env.PORT || 8888;
http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/api') {
    let raw = ''; for await (const c of req) raw += c;
    let status = 200; let out;
    try { out = await handle(store, { method: req.method, body: raw ? JSON.parse(raw) : null, key: req.headers['x-clave'] }, process.env.ADMIN_PIN); }
    catch (e) { status = e instanceof ApiError ? e.status : 500; out = { error: e.message }; }
    res.writeHead(status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(out));
  }
  try {
    const f = join('public', normalize(path === '/' ? '/index.html' : path));
    const b = await readFile(f);
    res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(b);
  } catch { res.writeHead(404); res.end(); }
}).listen(port, () => console.log(`http://localhost:${port}`));
