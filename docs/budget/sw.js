/* Service worker di Budget di Casa (generato da scripts/build.mjs: VERSION e ASSETS vengono sostituiti).
   - Guscio dell'app in cache, versionato: ogni build ha la sua cache e le vecchie vengono cancellate.
   - Pagina (navigazione): prima la rete (sempre l'ultima versione), la copia in cache se si è offline.
   - File con l'hash nel nome, icone e manifest: dalla cache.
   - Tutto il resto (Firebase, emulatori, altre origini) non passa da qui: i dati li gestisce Firestore. */
const VERSION = "1.0.0-57940ff7";
const CACHE = 'bdc-shell-' + VERSION;
const ASSETS = ["index.html","app.ZSNZBYIS.js","style.BWHNBJ6L.css","manifest.webmanifest","icons/icon-192.png","icons/apple-touch-icon.png","icons/favicon-32.png"];
const NAV_TIMEOUT_MS = 4000;

const scopeUrl = new URL(self.registration.scope);
const indexUrl = new URL('index.html', scopeUrl).href;
const assetUrls = new Set(ASSETS.map(a => new URL(a, scopeUrl).href));

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS.map(a => new Request(new URL(a, scopeUrl).href, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bdc-shell-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function fromNetworkFirst(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NAV_TIMEOUT_MS);
  let res = null;
  try {
    res = await fetch(request, { cache: 'no-cache', signal: controller.signal });
  } catch (e) {
    res = null; // offline, rete lentissima o richiesta annullata
  }
  clearTimeout(timer);
  if (res && (res.ok || res.type === 'opaqueredirect')) return res;
  const cached = await caches.match(indexUrl, { cacheName: CACHE });
  return cached || res || Response.error();
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) return;
  if (req.mode === 'navigate') { event.respondWith(fromNetworkFirst(req)); return; }
  url.search = ''; url.hash = '';
  if (assetUrls.has(url.href)) {
    event.respondWith(caches.match(url.href, { cacheName: CACHE }).then(hit => hit || fetch(req)));
  }
});
