/* Server statico di sviluppo/test: serve ../docs come GitHub Pages sotto /Progettini-personali/
   (l'app è quindi su /Progettini-personali/budget/) e, solo per i test, inoltra alla stessa origine
   le chiamate agli emulatori Firebase (così la CSP "connect-src 'self'" resta quella di produzione).
   Uso: npm run serve  [-- --port 5173]  ->  http://127.0.0.1:5173/Progettini-personali/budget/?emulator=1 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(here, '..', '..', 'docs');
const BASE = '/Progettini-personali/';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.gz': 'application/gzip', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webp': 'image/webp'
};
// emulatori: Firestore (8080) e Auth (9099), raggiunti dalla pagina tramite questo server
const PROXY = [
  ['/google.firestore.v1.Firestore/', 8080],
  ['/v1/projects/', 8080],
  ['/identitytoolkit.googleapis.com/', 9099],
  ['/securetoken.googleapis.com/', 9099],
  ['/emulator/', 9099]
];

function proxy(req, res, port) {
  const up = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: Object.assign({}, req.headers, { host: '127.0.0.1:' + port }) }, upRes => {
    res.writeHead(upRes.statusCode || 502, upRes.headers);
    upRes.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.on('aborted', () => up.destroy());
  res.on('close', () => up.destroy());
  req.pipe(up);
}

export async function startServer(opts) {
  const o = opts || {};
  const root = o.root || DEFAULT_ROOT;
  const useProxy = o.proxy !== false;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (useProxy) {
        const p = PROXY.find(([prefix]) => url.pathname.startsWith(prefix));
        if (p) { proxy(req, res, p[1]); return; }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
      if (url.pathname === '/' || url.pathname === BASE.slice(0, -1)) { res.writeHead(301, { Location: BASE + 'budget/' }); res.end(); return; }
      if (!url.pathname.startsWith(BASE)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404'); return; }
      const rel = decodeURIComponent(url.pathname.slice(BASE.length));
      let file = path.resolve(root, rel);
      if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
      let st = await fs.stat(file).catch(() => null);
      if (st && st.isDirectory()) {
        if (!url.pathname.endsWith('/')) { res.writeHead(301, { Location: url.pathname + '/' + url.search }); res.end(); return; }
        file = path.join(file, 'index.html');
        st = await fs.stat(file).catch(() => null);
      }
      if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404'); return; }
      const body = await fs.readFile(file);
      // come GitHub Pages: cache HTTP di 10 minuti (il service worker deve comunque aggiornarsi da solo)
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'max-age=600' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (e) {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(o.port || 0, o.host || '127.0.0.1', resolve); });
  const port = server.address().port;
  return {
    port,
    origin: 'http://' + (o.host || '127.0.0.1') + ':' + port,
    appUrl: 'http://' + (o.host || '127.0.0.1') + ':' + port + BASE + 'budget/',
    close: () => new Promise(r => { server.closeAllConnections && server.closeAllConnections(); server.close(() => r()); })
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const port = i > 0 ? Number(process.argv[i + 1]) : 5173;
  const s = await startServer({ port, proxy: !process.argv.includes('--no-proxy') });
  console.log('Budget di Casa: ' + s.appUrl + '   (con gli emulatori avviati: ' + s.appUrl + '?emulator=1)');
}
