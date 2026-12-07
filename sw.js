const VERSION = 'sohba-1796686574';
const SHELL = [
  './', 'index.html', 'styles.css', 'app.js', 'config.js', 'manifest.webmanifest',
  'icon-72-v4.png', 'icon-192-v4.png', 'icon-512-v4.png', 'icon-maskable-192-v4.png', 'icon-maskable-512-v4.png',
  'apple-touch-icon-v4.png', 'favicon-v4.png'
];

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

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
        const fresh = await fetch(req, { cache: 'no-store' });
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
  const codeFile = /\.(js|css)$/i.test(url.pathname);
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    if (cacheFirst) {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
    }
    try {
      const fresh = await fetch(req, codeFile ? { cache: 'no-store' } : undefined);
      if (fresh && fresh.ok) c.put(req, fresh.clone());
      return fresh;
    } catch (err) {
      const hit = await c.match(req, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});

/* ---------- web push: ringing + message alerts ---------- */
function callTag(id) { return 'call-' + id; }

async function closeTag(tag) {
  try { const ns = await self.registration.getNotifications({ tag }); ns.forEach((n) => n.close()); } catch (e) { }
}

async function openFromNotification(d, action) {
  const q = new URLSearchParams();
  if (d.t === 'call') {
    q.set('call', d.call || ''); q.set('conv', d.conv || ''); q.set('kind', d.kind || 'voice');
    q.set('from', d.from || ''); q.set('name', d.name || ''); q.set('act', action === 'decline' ? 'decline' : 'accept');
  }
  const hash = d.conv ? '#/chat/' + d.conv : '#/messages';
  const base = q.toString() ? './?' + q.toString() : './';
  const url = base + hash;
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of list) {
    let ok = false;
    try { await c.navigate(url); ok = true; } catch (e) { }
    try { await c.focus(); ok = true; } catch (e) { }
    if (ok) return;
  }
  await self.clients.openWindow(url);
}

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { try { d = { t: 'msg', text: e.data.text() }; } catch (e2) { d = {}; } }
  if (!d || !d.t) return;
  const en = d.lang === 'en';
  const nm = d.name || 'صحبة';

  if (d.t === 'cancel') { e.waitUntil(closeTag(callTag(d.call))); return; }

  if (d.t === 'call') {
    const body = d.kind === 'video' ? (en ? 'Video call' : 'مكالمة فيديو') : (en ? 'Voice call' : 'مكالمة صوتية');
    e.waitUntil(self.registration.showNotification(nm + (en ? ' is calling you' : ' بيتصل بك'), {
      body,
      tag: callTag(d.call),
      renotify: true,
      requireInteraction: true,
      vibrate: [500, 250, 500, 250, 500],
      timestamp: Date.now(),
      icon: 'icon-192-v4.png',
      badge: 'icon-72-v4.png',
      actions: [
        { action: 'accept', title: en ? 'Accept' : 'رد' },
        { action: 'decline', title: en ? 'Decline' : 'رفض' }
      ],
      data: { t: 'call', call: d.call, conv: d.conv, kind: d.kind, from: d.from, name: d.name }
    }));
    return;
  }

  if (d.t === 'missed') {
    const body = d.kind === 'video' ? (en ? 'Video call' : 'مكالمة فيديو') : (en ? 'Voice call' : 'مكالمة صوتية');
    e.waitUntil(self.registration.showNotification(en ? 'Missed call from ' + nm : 'مكالمة فائتة من ' + nm, {
      body,
      tag: callTag(d.call),
      renotify: true,
      icon: 'icon-192-v4.png',
      badge: 'icon-72-v4.png',
      data: { t: 'missed', conv: d.conv, call: d.call }
    }));
    return;
  }

  e.waitUntil(self.registration.showNotification(nm, {
    body: d.text || (en ? 'New message' : 'رسالة جديدة'),
    tag: 'conv-' + d.conv,
    icon: 'icon-192-v4.png',
    badge: 'icon-72-v4.png',
    data: { t: 'msg', conv: d.conv }
  }));
});

self.addEventListener('notificationclick', (e) => {
  const d = (e.notification && e.notification.data) || {};
  try { e.notification.close(); } catch (err) { }
  if (d.t === 'call') { e.waitUntil(openFromNotification(d, e.action)); return; }
  if (d.conv) { e.waitUntil(openFromNotification({ t: 'msg', conv: d.conv }, '')); }
});
