// Shows push notices, and keeps the app usable on a bad connection. Pages and data
// always come from the network, so prices and stock are never stale; only files
// whose names change with their content are kept.
const CACHE = 'zarqa-static-v1';
const OFFLINE = '/offline.html';
const KEEP = 200;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, '/icons/icon-192.png'])));
});

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  const names = typeof caches === 'undefined' ? [] : await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith('zarqa-') && name !== CACHE).map((name) => caches.delete(name)));
  await self.clients.claim();
})()));

async function staticFile(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    const keys = (await cache.keys()).filter((key) => key.url.includes('/_next/static/'));
    await Promise.all(keys.slice(0, Math.max(0, keys.length - KEEP)).map((key) => cache.delete(key)));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
  } else if (url.pathname === '/icons/icon-192.png') {
    // The offline screen's own picture.
    event.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname)) || Response.error()));
  } else if (url.pathname.startsWith('/_next/static/') && self.location.hostname !== 'localhost') {
    // Development file names do not change with their content, so localhost is left alone.
    event.respondWith(staticFile(request));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json().data || {}; } catch { /* still show something below */ }
  // Browsers require a visible notice for every push.
  event.waitUntil(self.registration.showNotification(data.title || 'ZARQA', {
    body: data.body || 'Ada kabar baru.', icon: '/icons/icon-192.png', badge: '/icons/badge.png',
    tag: data.id || undefined, data: { link: data.link },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = event.notification.data && event.notification.data.link;
  // Only pages of this site.
  const target = new URL(typeof link === 'string' ? link : '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open) {
      await open.focus();
      if (await open.navigate(url).catch(() => null)) return;
    }
    await self.clients.openWindow(url);
  })());
});
