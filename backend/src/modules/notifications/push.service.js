import crypto from 'crypto';
import { createRequire } from 'module';
import { executeQuery, isUsingFallback, getMemoryStore } from '../../database/db.js';
import logger from '../../utils/logger.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

let pushSender = (sub, payload, opts) => webpush.sendNotification(sub, payload, opts);

export function setPushSenderForTest(customSender) {
  pushSender =
    typeof customSender === 'function'
      ? customSender
      : (sub, payload, opts) => webpush.sendNotification(sub, payload, opts);
}

let cachedVapidConfig = null;
let vapidInitPromise = null;
let pushTablesEnsured = false;

async function ensurePushTables() {
  if (pushTablesEnsured || isUsingFallback()) return;
  try {
    await executeQuery(`CREATE TABLE IF NOT EXISTS push_vapid_keys (
      id TINYINT UNSIGNED PRIMARY KEY,
      public_key VARCHAR(255) NOT NULL,
      private_key VARCHAR(255) NOT NULL,
      subject VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);

    await executeQuery(`CREATE TABLE IF NOT EXISTS push_subscriptions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      business_id BIGINT UNSIGNED NOT NULL,
      user_id BIGINT UNSIGNED NOT NULL,
      endpoint VARCHAR(700) NOT NULL,
      endpoint_hash CHAR(64) NOT NULL,
      p256dh VARCHAR(255) NOT NULL,
      auth VARCHAR(255) NOT NULL,
      user_agent VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_push_user_endpoint (user_id, endpoint_hash),
      INDEX idx_push_business_user (business_id, user_id),
      INDEX idx_push_endpoint_hash (endpoint_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`);
    pushTablesEnsured = true;
  } catch (err) {
    logger.warn(`[WebPush] Could not ensure push tables: ${err.message}`);
  }
}

function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint || '')).digest('hex');
}

function normalizeSubject(rawSubject) {
  const s = String(rawSubject || '').trim();
  if (!s) return 'mailto:support@whatsappdrt.cloud';
  if (s.startsWith('mailto:') || s.startsWith('https://')) return s;
  if (s.includes('@')) return `mailto:${s}`;
  return 'mailto:support@whatsappdrt.cloud';
}

function isValidPushEndpoint(endpoint) {
  if (typeof endpoint !== 'string') return false;
  const trimmed = endpoint.trim();
  return (
    trimmed.length >= 16 &&
    trimmed.length <= 700 &&
    (/^https:\/\//i.test(trimmed) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(trimmed))
  );
}

/**
 * Load or generate persistent VAPID keypair for Web Push.
 * Priority: environment variables -> persisted DB/memory keypair.
 */
export async function getVapidConfig() {
  if (cachedVapidConfig) return cachedVapidConfig;
  if (vapidInitPromise) return vapidInitPromise;

  vapidInitPromise = (async () => {
    await ensurePushTables();
    const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
    const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
    const subject = normalizeSubject(process.env.VAPID_SUBJECT);

    if (envPublic && envPrivate) {
      webpush.setVapidDetails(subject, envPublic, envPrivate);
      cachedVapidConfig = { publicKey: envPublic, privateKey: envPrivate, subject };
      return cachedVapidConfig;
    }

    if (isUsingFallback()) {
      const store = getMemoryStore();
      if (!store.push_vapid_keys) {
        const generated = webpush.generateVAPIDKeys();
        store.push_vapid_keys = {
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
          subject
        };
      }
      const cfg = store.push_vapid_keys;
      webpush.setVapidDetails(cfg.subject || subject, cfg.publicKey, cfg.privateKey);
      cachedVapidConfig = {
        publicKey: cfg.publicKey,
        privateKey: cfg.privateKey,
        subject: cfg.subject || subject
      };
      return cachedVapidConfig;
    }

    const existing = await executeQuery(
      'SELECT public_key, private_key, subject FROM push_vapid_keys WHERE id = 1 LIMIT 1'
    );
    if (existing?.[0]?.public_key && existing?.[0]?.private_key) {
      const row = existing[0];
      const rowSubject = normalizeSubject(row.subject || subject);
      webpush.setVapidDetails(rowSubject, row.public_key, row.private_key);
      cachedVapidConfig = {
        publicKey: row.public_key,
        privateKey: row.private_key,
        subject: rowSubject
      };
      return cachedVapidConfig;
    }

    const generated = webpush.generateVAPIDKeys();
    await executeQuery(
      'INSERT IGNORE INTO push_vapid_keys (id, public_key, private_key, subject) VALUES (1, ?, ?, ?)',
      [generated.publicKey, generated.privateKey, subject]
    );
    const saved = await executeQuery(
      'SELECT public_key, private_key, subject FROM push_vapid_keys WHERE id = 1 LIMIT 1'
    );
    const finalRow = saved?.[0] || {
      public_key: generated.publicKey,
      private_key: generated.privateKey,
      subject
    };
    const finalSubject = normalizeSubject(finalRow.subject || subject);
    webpush.setVapidDetails(finalSubject, finalRow.public_key, finalRow.private_key);
    cachedVapidConfig = {
      publicKey: finalRow.public_key,
      privateKey: finalRow.private_key,
      subject: finalSubject
    };
    logger.info('[WebPush] Initialized persistent VAPID keys in database');
    return cachedVapidConfig;
  })().finally(() => {
    vapidInitPromise = null;
  });

  return vapidInitPromise;
}

export async function getPublicVapidKey() {
  const cfg = await getVapidConfig();
  return cfg.publicKey;
}

export async function savePushSubscription({ businessId, userId, subscription, userAgent = '' }) {
  await ensurePushTables();
  const bId = Number(businessId);
  const uId = Number(userId);
  if (!bId || !uId) {
    throw new Error('Authenticated user and business are required to subscribe.');
  }

  const endpoint = String(subscription?.endpoint || '').trim();
  const p256dh = String(subscription?.keys?.p256dh || '').trim();
  const auth = String(subscription?.keys?.auth || '').trim();

  if (!isValidPushEndpoint(endpoint) || !p256dh || !auth) {
    const err = new Error('Invalid Web Push subscription payload.');
    err.statusCode = 400;
    throw err;
  }

  const endpointHash = hashEndpoint(endpoint);
  const cleanUa = String(userAgent || '').slice(0, 250) || null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!Array.isArray(store.push_subscriptions)) store.push_subscriptions = [];
    // Isolate shared browsers: an endpoint belongs to the currently active signed-in user
    store.push_subscriptions = store.push_subscriptions.filter(
      (s) => s.endpoint_hash !== endpointHash
    );
    const nextId =
      (store.push_subscriptions.length > 0
        ? Math.max(...store.push_subscriptions.map((s) => s.id || 0))
        : 0) + 1;
    const record = {
      id: nextId,
      business_id: bId,
      user_id: uId,
      endpoint,
      endpoint_hash: endpointHash,
      p256dh,
      auth,
      user_agent: cleanUa,
      created_at: new Date().toISOString()
    };
    store.push_subscriptions.push(record);
    return { id: record.id, subscribed: true };
  }

  await executeQuery('DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND user_id != ?', [
    endpointHash,
    uId
  ]);

  await executeQuery(
    `INSERT INTO push_subscriptions (business_id, user_id, endpoint, endpoint_hash, p256dh, auth, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       business_id = VALUES(business_id),
       endpoint = VALUES(endpoint),
       p256dh = VALUES(p256dh),
       auth = VALUES(auth),
       user_agent = VALUES(user_agent),
       updated_at = CURRENT_TIMESTAMP`,
    [bId, uId, endpoint, endpointHash, p256dh, auth, cleanUa]
  );

  return { subscribed: true };
}

export async function removePushSubscription({ userId, endpoint = '' }) {
  const uId = Number(userId);
  if (!uId) return { unsubscribed: false };
  const cleanEndpoint = String(endpoint || '').trim();
  const endpointHash = cleanEndpoint ? hashEndpoint(cleanEndpoint) : null;

  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (!Array.isArray(store.push_subscriptions)) store.push_subscriptions = [];
    store.push_subscriptions = store.push_subscriptions.filter((s) => {
      if (Number(s.user_id) !== uId) return true;
      if (endpointHash && s.endpoint_hash !== endpointHash) return true;
      return false;
    });
    return { unsubscribed: true };
  }

  if (endpointHash) {
    await executeQuery('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint_hash = ?', [
      uId,
      endpointHash
    ]);
  } else {
    await executeQuery('DELETE FROM push_subscriptions WHERE user_id = ?', [uId]);
  }

  return { unsubscribed: true };
}

export async function getPushStatus({ businessId, userId, endpoint = '' }) {
  await ensurePushTables();
  const publicKey = await getPublicVapidKey();
  const uId = Number(userId);
  const bId = Number(businessId);
  const endpointHash = endpoint ? hashEndpoint(String(endpoint).trim()) : null;

  if (!uId || !bId) {
    return { publicKey, subscriptionCount: 0, currentDeviceSubscribed: false };
  }

  if (isUsingFallback()) {
    const store = getMemoryStore();
    const list = (store.push_subscriptions || []).filter(
      (s) => Number(s.business_id) === bId && Number(s.user_id) === uId
    );
    return {
      publicKey,
      subscriptionCount: list.length,
      currentDeviceSubscribed: endpointHash
        ? list.some((s) => s.endpoint_hash === endpointHash)
        : list.length > 0
    };
  }

  const rows = await executeQuery(
    'SELECT endpoint_hash FROM push_subscriptions WHERE business_id = ? AND user_id = ?',
    [bId, uId]
  );
  const list = Array.isArray(rows) ? rows : [];
  return {
    publicKey,
    subscriptionCount: list.length,
    currentDeviceSubscribed: endpointHash
      ? list.some((s) => s.endpoint_hash === endpointHash)
      : list.length > 0
  };
}

async function deleteSubscriptionByHash(endpointHash) {
  if (!endpointHash) return;
  if (isUsingFallback()) {
    const store = getMemoryStore();
    if (Array.isArray(store.push_subscriptions)) {
      store.push_subscriptions = store.push_subscriptions.filter(
        (s) => s.endpoint_hash !== endpointHash
      );
    }
    return;
  }
  await executeQuery('DELETE FROM push_subscriptions WHERE endpoint_hash = ?', [endpointHash]).catch(
    () => {}
  );
}

async function dispatchToSubscriptions(subscriptions, payloadObj) {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    return { total: 0, sent: 0, removed: 0 };
  }

  await getVapidConfig();
  const payload = JSON.stringify(payloadObj);

  let sent = 0;
  let removed = 0;

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await pushSender(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth }
          },
          payload,
          { TTL: 3600 }
        );
        sent += 1;
      } catch (err) {
        const statusCode = Number(err?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          removed += 1;
          await deleteSubscriptionByHash(sub.endpoint_hash);
        } else {
          logger.warn(`[WebPush] Push delivery failed (status=${statusCode || 'unknown'}): ${err.message}`);
        }
      }
    })
  );

  return { total: subscriptions.length, sent, removed };
}

export async function sendWebPushForNotification(notification) {
  if (!notification?.business_id || !notification?.title) return { total: 0, sent: 0, removed: 0 };

  const bId = Number(notification.business_id);
  const uId = notification.user_id ? Number(notification.user_id) : null;

  let subs = [];
  if (isUsingFallback()) {
    const store = getMemoryStore();
    subs = (store.push_subscriptions || []).filter(
      (s) => Number(s.business_id) === bId && (!uId || Number(s.user_id) === uId)
    );
  } else {
    let sql = 'SELECT endpoint, endpoint_hash, p256dh, auth FROM push_subscriptions WHERE business_id = ?';
    const params = [bId];
    if (uId) {
      sql += ' AND user_id = ?';
      params.push(uId);
    }
    subs = (await executeQuery(sql, params)) || [];
  }

  if (subs.length === 0) return { total: 0, sent: 0, removed: 0 };

  const targetUrl = notification.link || '/inbox';
  const result = await dispatchToSubscriptions(subs, {
    title: notification.title,
    body: notification.message || '',
    icon: '/icon.png?v=drt1',
    badge: '/icon.png?v=drt1',
    tag: notification.id ? `cf-notif-${notification.id}` : `cf-${targetUrl}-${Date.now()}`,
    data: {
      url: targetUrl,
      notificationId: notification.id || null,
      type: notification.type || 'info'
    }
  });
  logger.info(
    `[WebPush] "${notification.title}" (biz=${bId}, user=${uId || 'all'}): sent=${result.sent}/${result.total}, removed=${result.removed}`
  );
  return result;
}

export async function sendTestPushNotification({ businessId, userId }) {
  const bId = Number(businessId);
  const uId = Number(userId);
  if (!bId || !uId) return { total: 0, sent: 0, removed: 0 };

  let subs = [];
  if (isUsingFallback()) {
    const store = getMemoryStore();
    subs = (store.push_subscriptions || []).filter(
      (s) => Number(s.business_id) === bId && Number(s.user_id) === uId
    );
  } else {
    subs =
      (await executeQuery(
        'SELECT endpoint, endpoint_hash, p256dh, auth FROM push_subscriptions WHERE business_id = ? AND user_id = ?',
        [bId, uId]
      )) || [];
  }

  return dispatchToSubscriptions(subs, {
    title: 'Browser Push Active',
    body: 'New Inbox chats & Leads Manager alerts will appear here even when this tab is closed.',
    icon: '/icon.png?v=drt1',
    badge: '/icon.png?v=drt1',
    tag: `cf-test-push-${uId}`,
    data: {
      url: '/inbox',
      type: 'success'
    }
  });
}

export default {
  getVapidConfig,
  getPublicVapidKey,
  savePushSubscription,
  removePushSubscription,
  getPushStatus,
  sendWebPushForNotification,
  sendTestPushNotification
};
