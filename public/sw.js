// Guarda la app en el teléfono para que abra aunque no haya señal.
const CACHE = 'copa-v5';
const SHELL = ['/', '/app.css', '/js/app.js', '/js/scoring.js', '/js/sync.js', '/manifest.webmanifest', '/img/clubhouse.jpg', '/img/icon-192.png',
  ...[400, 500, 600].flatMap((w) => [`/fonts/oswald-latin-${w}-normal.woff2`, `/fonts/barlow-latin-${w}-normal.woff2`]),
  '/fonts/cormorant-garamond-latin-700-normal.woff2'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); });
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname === '/api') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.pathname);
    const net = fetch(e.request).then((r) => { if (r.ok) cache.put(url.pathname, r.clone()); return r; });
    if (!hit) return net;
    net.catch(() => {});
    // Con mala señal no esperamos más de 2,5 segundos.
    return Promise.race([net, new Promise((r) => setTimeout(r, 2500, hit))]).catch(() => hit);
  })());
});
