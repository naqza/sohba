const VERSION = 'sohba-1796518079';
const SHELL = [
  './', 'index.html', 'styles.css', 'app.js', 'config.js', 'manifest.webmanifest',
  'icon-72-v4.png', 'icon-192-v4.png', 'icon-512-v4.png', 'icon-maskable-192-v4.png', 'icon-maskable-512-v4.png',
  'apple-touch-icon-v4.png', 'favicon-v4.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API calls and media go straight to the network

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const c = await caches.open(VERSION);
        c.put('index.html', fresh.clone());
        return fresh;
      } catch (err) {
        const c = await caches.open(VERSION);
        return (await c.match('index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }

  const cacheFirst = /\.(png|jpe?g|webp|svg|ico|webmanifest)$/i.test(url.pathname);
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    if (cacheFirst) {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
    }
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) c.put(req, fresh.clone());
      return fresh;
    } catch (err) {
      const hit = await c.match(req, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});
