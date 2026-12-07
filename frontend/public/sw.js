/* Service Worker for CampaignFlow / WhatsApp DRT Web Push Notifications */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch (_) {
      payload = { title: 'New Notification', body: event.data.text() };
    }
  }

  const title = payload.title || 'New Lead / Message';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icon.png?v=drt1',
    badge: payload.badge || '/icon.png?v=drt1',
    tag: payload.tag || 'cf-lead-inbox-push',
    renotify: true,
    data: payload.data || { url: '/inbox' }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawPath = String(event.notification?.data?.url || '/inbox');
  const safePath = rawPath.startsWith('/') ? rawPath : '/inbox';
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.startsWith(self.location.origin)) {
          if ('focus' in client) {
            client.focus();
          }
          if ('postMessage' in client) {
            client.postMessage({ type: 'NAVIGATE_PUSH', url: safePath });
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
