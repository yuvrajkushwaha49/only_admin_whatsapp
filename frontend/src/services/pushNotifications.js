import api from './api';

export function isWebPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getReadyServiceWorkerRegistration() {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

export async function getCurrentDevicePushState() {
  if (!isWebPushSupported()) {
    return { supported: false, permission: 'unsupported', subscribed: false, endpoint: '' };
  }
  const permission = Notification.permission;
  if (permission !== 'granted') {
    return { supported: true, permission, subscribed: false, endpoint: '' };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return {
      supported: true,
      permission,
      subscribed: Boolean(sub),
      endpoint: sub?.endpoint || ''
    };
  } catch (_) {
    return { supported: true, permission, subscribed: false, endpoint: '' };
  }
}

export async function syncBrowserPushSubscription({ prompt = false } = {}) {
  if (!isWebPushSupported()) {
    return { supported: false, subscribed: false, permission: 'unsupported' };
  }

  let permission = Notification.permission;
  if (permission === 'denied') {
    return { supported: true, subscribed: false, permission: 'denied' };
  }

  if (permission !== 'granted') {
    if (!prompt) {
      return { supported: true, subscribed: false, permission };
    }
    permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { supported: true, subscribed: false, permission };
    }
  }

  const registration = await getReadyServiceWorkerRegistration();
  const keyRes = await api.get('/notifications/push/public-key');
  const publicKey = keyRes.data?.data?.publicKey;
  if (!publicKey) {
    throw new Error('Server VAPID public key is unavailable.');
  }

  const applicationServerKey = urlBase64ToUint8Array(publicKey);
  let subscription = await registration.pushManager.getSubscription();

  if (subscription) {
    // Re-subscribe cleanly if VAPID key rotated
    try {
      const existingKey = subscription.options?.applicationServerKey;
      if (existingKey) {
        const existingBytes = new Uint8Array(existingKey);
        const mismatch =
          existingBytes.length !== applicationServerKey.length ||
          existingBytes.some((b, i) => b !== applicationServerKey[i]);
        if (mismatch) {
          await subscription.unsubscribe();
          subscription = null;
        }
      }
    } catch (_) {}
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey
    });
  }

  await api.post('/notifications/push/subscribe', {
    subscription: subscription.toJSON()
  });

  return {
    supported: true,
    subscribed: true,
    permission: 'granted',
    endpoint: subscription.endpoint
  };
}

export async function disableBrowserPush() {
  if (!isWebPushSupported()) return { unsubscribed: false };
  let endpoint = '';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      endpoint = sub.endpoint || '';
      await sub.unsubscribe();
    }
  } catch (_) {}

  try {
    await api.post('/notifications/push/unsubscribe', { endpoint });
  } catch (_) {}

  return { unsubscribed: true };
}

export async function sendTestWebPush() {
  const res = await api.post('/notifications/push/test');
  return res.data;
}

export async function showBrowserNotificationFallback(notif) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  const isBackground = document.visibilityState !== 'visible' || !document.hasFocus();
  if (!isBackground) return;

  const title = notif?.title || 'New Notification';
  const targetUrl = notif?.link || '/inbox';
  const tag = `cf-${targetUrl}-${notif?.id || Date.now()}`;
  const options = {
    body: notif?.message || '',
    icon: '/icon.png?v=drt1',
    badge: '/icon.png?v=drt1',
    tag,
    data: { url: targetUrl, notificationId: notif?.id || null, type: notif?.type || 'info' }
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      if (reg?.showNotification) {
        await reg.showNotification(title, options);
        return;
      }
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch (_) {}
}
