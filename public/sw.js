self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: 'Rummikub Duo', body: event.data.text() || 'Du bist dran!', url: '/' };
  }

  const title = data.title || 'Rummikub Duo';
  const targetUrl = new URL(data.url || '/', self.location.origin).href;
  const forceShow = Boolean(data.forceShow);
  const options = {
    body: data.body || 'Du bist dran!',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: data.tag || 'rummikub-turn',
    renotify: true,
    vibrate: [80, 50, 100],
    data: { url: targetUrl }
  };

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (!forceShow) {
        const hasVisibleClient = clientList.some((c) => {
          if (c.visibilityState !== 'visible' && !c.focused) return false;
          try {
            const cUrl = new URL(c.url);
            const tUrl = new URL(targetUrl);
            if (tUrl.searchParams.get('g')) {
              return cUrl.searchParams.get('g') === tUrl.searchParams.get('g');
            }
            return cUrl.origin === tUrl.origin;
          } catch {
            return false;
          }
        });
        if (hasVisibleClient) return Promise.resolve();
      }
      return self.registration.showNotification(title, options);
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification?.data?.url || '/', self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && client.url !== targetUrl) {
            return client.navigate(targetUrl).catch(() => {});
          }
          return Promise.resolve();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return Promise.resolve();
    })
  );
});
