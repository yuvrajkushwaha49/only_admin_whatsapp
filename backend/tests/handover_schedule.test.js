import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '19999';
delete process.env.META_ACCESS_TOKEN;
delete process.env.WHATSAPP_TOKEN;

const { checkConnection, getMemoryStore } = await import('../src/database/db.js');
const { isWithinWorkingHours, handleInboundEvent } = await import(
  '../src/modules/automations/automationEngine.service.js'
);

await checkConnection();

describe('Automation Handover Working Hours & 24h Cooldown', () => {
  beforeEach(() => {
    delete process.env.META_ACCESS_TOKEN;
    delete process.env.WHATSAPP_TOKEN;
    const store = getMemoryStore();
    store.whatsapp_accounts = [
      { id: 1, business_id: 50, phone_number_id: 'mock_phone_50', waba_id: 'mock_waba_50', access_token_encrypted: null }
    ];
    store.automation_sessions = [];
    store.automation_versions = [];
    store.whatsapp_messages = [];
  });

  it('evaluates Asia/Kolkata working hours accurately for day vs night', () => {
    const cfg = {
      workingHoursEnabled: true,
      workingHoursStart: '09:00',
      workingHoursEnd: '19:00',
      workingHoursTimezone: 'Asia/Kolkata'
    };

    // 05:30 UTC = 11:00 IST (Working hours)
    assert.equal(isWithinWorkingHours(cfg, new Date('2026-12-07T05:30:00Z')), true);
    // 16:30 UTC = 22:00 IST (Night / Outside working hours)
    assert.equal(isWithinWorkingHours(cfg, new Date('2026-12-07T16:30:00Z')), false);
    // 20:00 UTC = 01:30 IST (Late night / Outside working hours)
    assert.equal(isWithinWorkingHours(cfg, new Date('2026-12-07T20:00:00Z')), false);
  });

  it('sends handoverMessage only once per 4 hours during working hours', async () => {
    const store = getMemoryStore();
    const handoverMsg = 'I am connecting you with one of our team members right now. Please wait a moment.';
    const versionDef = {
      steps: [
        {
          id: 'step_1',
          name: 'Welcome',
          messageType: 'text',
          isFirst: true,
          content: 'Hi!',
          buttons: [{ id: 'btn_human', text: 'Talk to Human', action: 'human_handover' }]
        }
      ],
      fallback: {
        workingHoursEnabled: false,
        handoverMessage: handoverMsg,
        afterHoursMessage: 'We are offline right now.',
        handoverCooldownHours: 4
      }
    };

    store.automation_versions.push({ id: 101, automation_id: 1, definition: versionDef });
    store.automation_sessions.push({
      id: 1001,
      business_id: 50,
      automation_id: 1,
      version_id: 101,
      whatsapp_account_id: 1,
      conversation_id: 700,
      contact_id: 800,
      customer_phone: '919999000011',
      current_step_id: 'step_1',
      status: 'active',
      unexpected_reply_count: 0,
      updated_at: new Date()
    });

    const contact = { id: 800, phone: '919999000011', first_name: 'Test' };
    const conversation = { id: 700, customer_phone: '919999000011' };

    const first = await handleInboundEvent({
      businessId: 50,
      accountId: 1,
      contact,
      conversation,
      message: { message_body: 'Talk to Human', message_type: 'text' }
    });
    assert.equal(first.action, 'human_handover');
    assert.equal(first.suppressedByCooldown, undefined);
    assert.equal(store.whatsapp_messages.filter((m) => m.message_body === handoverMsg).length, 1);

    // Second handover attempt 2 hours later (within 24h) should suppress handoverMsg
    store.automation_sessions.push({
      id: 1002,
      business_id: 50,
      automation_id: 1,
      version_id: 101,
      whatsapp_account_id: 1,
      conversation_id: 700,
      contact_id: 800,
      customer_phone: '919999000011',
      current_step_id: 'step_1',
      status: 'active',
      unexpected_reply_count: 0,
      updated_at: new Date()
    });

    const second = await handleInboundEvent({
      businessId: 50,
      accountId: 1,
      contact,
      conversation,
      message: { message_body: 'Talk to Human', message_type: 'text' }
    });
    assert.equal(second.suppressedByCooldown, true);
    assert.equal(store.whatsapp_messages.filter((m) => m.message_body === handoverMsg).length, 1);

    // Simulate previous handover was 5 hours ago -> should send again
    store.automation_sessions[0].updated_at = new Date(Date.now() - 5 * 3600 * 1000);
    store.whatsapp_messages[0].created_at = new Date(Date.now() - 5 * 3600 * 1000);
    store.automation_sessions.push({
      id: 1003,
      business_id: 50,
      automation_id: 1,
      version_id: 101,
      whatsapp_account_id: 1,
      conversation_id: 700,
      contact_id: 800,
      customer_phone: '919999000011',
      current_step_id: 'step_1',
      status: 'active',
      unexpected_reply_count: 0,
      updated_at: new Date()
    });

    const third = await handleInboundEvent({
      businessId: 50,
      accountId: 1,
      contact,
      conversation,
      message: { message_body: 'Talk to Human', message_type: 'text' }
    });
    assert.equal(third.suppressedByCooldown, undefined);
    assert.equal(store.whatsapp_messages.filter((m) => m.message_body === handoverMsg).length, 2);
  });

  it('sends afterHoursMessage instead of handoverMessage outside working hours', async () => {
    const store = getMemoryStore();
    const handoverMsg = 'I am connecting you with one of our team members right now. Please wait a moment.';
    const nightMsg = 'Our team is offline at night. We will reply in the morning.';

    // Pick a 1-minute window guaranteed NOT to include current UTC minute
    const now = new Date();
    const pastMin = (now.getUTCHours() * 60 + now.getUTCMinutes() + 120) % 1440;
    const endMin = (pastMin + 5) % 1440;
    const fmt = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

    store.automation_versions.push({
      id: 201,
      automation_id: 2,
      definition: {
        steps: [
          {
            id: 'step_1',
            name: 'Welcome',
            messageType: 'text',
            isFirst: true,
            content: 'Hi!',
            buttons: [{ id: 'btn_human', text: 'Talk to Human', action: 'human_handover' }]
          }
        ],
        fallback: {
          workingHoursEnabled: true,
          workingHoursStart: fmt(pastMin),
          workingHoursEnd: fmt(endMin),
          workingHoursTimezone: 'UTC',
          handoverMessage: handoverMsg,
          afterHoursMessage: nightMsg,
          handoverCooldownHours: 4
        }
      }
    });
    store.automation_sessions.push({
      id: 2001,
      business_id: 50,
      automation_id: 2,
      version_id: 201,
      whatsapp_account_id: 1,
      conversation_id: 701,
      contact_id: 801,
      customer_phone: '919999000022',
      current_step_id: 'step_1',
      status: 'active',
      unexpected_reply_count: 0,
      updated_at: new Date()
    });

    const res = await handleInboundEvent({
      businessId: 50,
      accountId: 1,
      contact: { id: 801, phone: '919999000022', first_name: 'Night' },
      conversation: { id: 701, customer_phone: '919999000022' },
      message: { message_body: 'Talk to Human', message_type: 'text' }
    });

    assert.equal(res.afterHours, true);
    assert.equal(store.whatsapp_messages.filter((m) => m.message_body === handoverMsg).length, 0);
    assert.equal(store.whatsapp_messages.filter((m) => m.message_body === nightMsg).length, 1);
  });
});
