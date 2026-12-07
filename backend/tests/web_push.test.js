import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '19999';

const { checkConnection, getMemoryStore } = await import('../src/database/db.js');
const { default: pushService, setPushSenderForTest } = await import(
  '../src/modules/notifications/push.service.js'
);
const { default: notificationsService } = await import(
  '../src/modules/notifications/notifications.service.js'
);

await checkConnection();

describe('Web Push Notifications (VAPID + Subscriptions + Dispatch)', () => {
  beforeEach(() => {
    const store = getMemoryStore();
    store.users = [
      { id: 10, business_id: 99, role: 'owner', status: 'active' },
      { id: 11, business_id: 99, role: 'agent', status: 'active' }
    ];
    store.notifications = [];
    store.push_subscriptions = [];
    store.push_vapid_keys = null;
  });

  afterEach(() => {
    setPushSenderForTest(null);
  });

  it('generates and persists a stable VAPID public key', async () => {
    const pub1 = await pushService.getPublicVapidKey();
    const pub2 = await pushService.getPublicVapidKey();
    assert.ok(pub1 && pub1.length > 30);
    assert.equal(pub1, pub2);
  });

  it('saves, isolates per user on shared browser, and deletes push subscriptions', async () => {
    const store = getMemoryStore();
    await pushService.savePushSubscription({
      businessId: 99,
      userId: 10,
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device-1',
        keys: { p256dh: 'BOr7fakeKeyP256dh123456', auth: 'authSecret123456' }
      },
      userAgent: 'TestBrowser'
    });

    const ownerStatus = await pushService.getPushStatus({
      businessId: 99,
      userId: 10,
      endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device-1'
    });
    assert.equal(ownerStatus.subscriptionCount, 1);
    assert.equal(ownerStatus.currentDeviceSubscribed, true);

    // Switching user on the same browser endpoint transfers ownership cleanly
    await pushService.savePushSubscription({
      businessId: 99,
      userId: 11,
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device-1',
        keys: { p256dh: 'BOr7fakeKeyP256dh123456', auth: 'authSecret123456' }
      }
    });
    assert.equal(store.push_subscriptions.length, 1);
    assert.equal(store.push_subscriptions[0].user_id, 11);

    await pushService.removePushSubscription({
      userId: 11,
      endpoint: 'https://fcm.googleapis.com/fcm/send/shared-device-1'
    });
    assert.equal(store.push_subscriptions.length, 0);
  });

  it('dispatches Web Push on Leads/Inbox alerts and removes expired 410 subscriptions', async () => {
    const store = getMemoryStore();
    await pushService.savePushSubscription({
      businessId: 99,
      userId: 10,
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/owner-device-1',
        keys: { p256dh: 'BOr7fakeKeyP256dh123456', auth: 'authSecret123456' }
      }
    });
    await pushService.savePushSubscription({
      businessId: 99,
      userId: 11,
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/agent-device-expired',
        keys: { p256dh: 'BOr7fakeKeyP256dh654321', auth: 'authSecret654321' }
      }
    });

    const delivered = [];
    setPushSenderForTest(async (sub, payload) => {
      if (sub.endpoint.includes('agent-device-expired')) {
        const err = new Error('Gone');
        err.statusCode = 410;
        throw err;
      }
      delivered.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    });

    await notificationsService.notifyLeadOrInboxUsers({
      businessId: 99,
      assignedUserId: 11,
      title: 'New Lead in Leads Manager',
      message: 'Rahul Sharma (+919876543210)',
      type: 'success',
      link: '/leads'
    });
    await new Promise((r) => setTimeout(r, 60));

    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].endpoint, 'https://fcm.googleapis.com/fcm/send/owner-device-1');
    assert.equal(delivered[0].payload.title, 'New Lead in Leads Manager');
    assert.equal(delivered[0].payload.data.url, '/leads');
    assert.equal(store.push_subscriptions.length, 1);
  });
});
