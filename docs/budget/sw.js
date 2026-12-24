/* Service worker di Budget di Casa (generato da scripts/build.mjs: VERSION e le liste dei file vengono sostituiti).
   - Guscio dell'app in cache, versionato: ogni build ha la sua cache e le vecchie vengono cancellate.
   - Pagina (navigazione): prima la rete (sempre l'ultima versione), la copia in cache se si è offline.
   - File con l'hash nel nome, icone e manifest: dalla cache.
   - Codice caricato su richiesta (es. importazione da screenshot): in cache al primo uso, con il guscio.
   - Lettore di testo (OCR, alcuni MB): in cache al primo uso, in una cache a parte che dipende solo dai
     suoi file, così resta valida anche quando si aggiorna l'app.
   - Tutto il resto (Firebase, emulatori, altre origini) non passa da qui: i dati li gestisce Firestore. */
const VERSION = "1.8.0-09bcf481";
const CACHE = 'bdc-shell-' + VERSION;
const ASSETS = ["index.html","app.67CTVLQL.js","chunk.4YQV5UBK.js","style.N5GRSR2D.css","manifest.webmanifest","icons/icon-192.png","icons/apple-touch-icon.png","icons/favicon-32.png"];
const LAZY = ["barlow-500.XG5KS5C2.woff2","barlow-600.APFZWJSU.woff2","barlow-700.5OFOGNFS.woff2","carta-mps.PHC5RM4G.webp","chunk.FT74LYQH.js","chunk.HMGPDIA6.js","chunk.SFD5HGMH.js","hanken.ZZ3K7K5Y.woff2","lexend.E3UK65HO.woff2"];
const OCR_CACHE = 'bdc-ocr-' + "4dcbbaf5";
const OCR_ASSETS = ["ocr/4dcbbaf5/worker.min.js","ocr/4dcbbaf5/tesseract-core-simd-lstm.wasm.js","ocr/4dcbbaf5/tesseract-core-lstm.wasm.js","ocr/4dcbbaf5/ita.traineddata.gz"];
const NAV_TIMEOUT_MS = 4000;

const scopeUrl = new URL(self.registration.scope);
const indexUrl = new URL('index.html', scopeUrl).href;
const toUrls = list => new Set(list.map(a => new URL(a, scopeUrl).href));
const assetUrls = toUrls(ASSETS);
const lazyUrls = toUrls(LAZY);
const ocrUrls = toUrls(OCR_ASSETS);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS.map(a => new Request(new URL(a, scopeUrl).href, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  const old = k => (k.startsWith('bdc-shell-') && k !== CACHE) || (k.startsWith('bdc-ocr-') && k !== OCR_CACHE);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(old).map(k => caches.delete(k))))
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

/** Dalla cache se c'è, altrimenti dalla rete salvando una copia (file con nome versionato: non cambiano mai). */
async function cacheOnDemand(event, cacheName, url) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(url);
  if (hit) return hit;
  const res = await fetch(event.request);
  if (res && res.ok && res.status === 200) {
    // la copia si salva mentre la risposta arriva già a chi l'ha chiesta (memoria piena: si riscarica la prossima volta)
    event.waitUntil(cache.put(url, res.clone()).catch(() => {}));
  }
  return res;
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
  } else if (lazyUrls.has(url.href)) {
    event.respondWith(cacheOnDemand(event, CACHE, url.href));
  } else if (ocrUrls.has(url.href)) {
    event.respondWith(cacheOnDemand(event, OCR_CACHE, url.href));
  }
});
