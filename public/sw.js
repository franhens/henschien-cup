// Guarda la app en el teléfono para que abra aunque no haya señal.
const CACHE = 'copa-v33';
const SHELL = ['/', '/app.css', '/js/app.js', '/js/scoring.js', '/js/sync.js', '/manifest.webmanifest', '/img/clubhouse.jpg', '/img/copa-192.png',
  '/fonts/public-sans.woff2', '/fonts/cormorant.woff2'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); });
self.addEventListener('activate', (e) => e.waitUntil(
  (async () => {
    const old = (await caches.keys()).filter((k) => k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // Venía de una versión anterior: recarga lo que esté abierto.
    if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate?.(c.url)?.catch(() => {});
  })()));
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
