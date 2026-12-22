// Shows push notices and opens their page. It caches nothing: pages always come from the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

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
