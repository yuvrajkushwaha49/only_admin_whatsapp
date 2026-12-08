import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '19999';

const { checkConnection, getMemoryStore } = await import('../src/database/db.js');
const { handleInteractiveButtonTap } = await import(
  '../src/modules/interactive_buttons/interactiveButtons.service.js'
);
const { processWebhookPayload } = await import('../src/modules/webhooks/webhooks.service.js');

await checkConnection();

describe('Interactive Buttons Auto-Reply on Template & Interactive Taps', () => {
  beforeEach(() => {
    delete process.env.META_ACCESS_TOKEN;
    delete process.env.WHATSAPP_TOKEN;
    const store = getMemoryStore();
    store.whatsapp_accounts = [
      {
        id: 1,
        business_id: 2,
        phone_number_id: '1508586992332672',
        waba_id: '2541881686303388',
        access_token_encrypted: null
      }
    ];
    store.contacts = [
      { id: 10, business_id: 2, first_name: 'Yuvi', last_name: '', phone: '919565763089', status: 'active' }
    ];
    store.whatsapp_conversations = [
      { id: 20, business_id: 2, whatsapp_account_id: 1, contact_id: 10, customer_phone: '919565763089' }
    ];
    store.whatsapp_messages = [];
    store.automation_sessions = [];
    store.automation_versions = [];
    store.interactive_buttons = [
      {
        id: 5,
        business_id: 2,
        title: 'interest_set',
        is_active: 1,
        click_count: 0,
        follow_up_enabled: 0,
        follow_up_text: '',
        buttons_data: [
          {
            id: 'interested',
            label: '👍 Interested',
            when_chosen: 'Record feedback',
            auto_reply: 'Thank you {{name}}! Our team will contact you with DRT details shortly.'
          },
          {
            id: 'not_interested',
            label: 'Not Interested',
            when_chosen: 'Record feedback',
            auto_reply: 'Thanks for letting us know, {{name}}.'
          }
        ]
      }
    ];
  });

  it('sends auto_reply and increments click_count on Template Quick Reply button tap', async () => {
    const store = getMemoryStore();
    const res = await handleInteractiveButtonTap({
      businessId: 2,
      accountId: 1,
      contact: store.contacts[0],
      conversation: store.whatsapp_conversations[0],
      rawMsg: {
        type: 'button',
        button: { payload: 'Interested', text: 'Interested' }
      },
      textBody: 'Interested'
    });

    assert.equal(res.handledByInteractiveButton, true);
    assert.equal(res.autoReplySent, true);
    assert.equal(store.interactive_buttons[0].click_count, 1);
    assert.equal(store.whatsapp_messages.length, 1);
    assert.equal(
      store.whatsapp_messages[0].message_body,
      'Thank you Yuvi! Our team will contact you with DRT details shortly.'
    );
  });

  it('matches interactive button_reply by ID and ignores plain text messages', async () => {
    const store = getMemoryStore();

    const textRes = await handleInteractiveButtonTap({
      businessId: 2,
      accountId: 1,
      contact: store.contacts[0],
      conversation: store.whatsapp_conversations[0],
      rawMsg: { type: 'text', text: { body: 'Interested' } },
      textBody: 'Interested'
    });
    assert.equal(textRes.handledByInteractiveButton, false);

    const btnRes = await handleInteractiveButtonTap({
      businessId: 2,
      accountId: 1,
      contact: store.contacts[0],
      conversation: store.whatsapp_conversations[0],
      rawMsg: {
        type: 'interactive',
        interactive: {
          type: 'button_reply',
          button_reply: { id: 'not_interested', title: 'Not Interested' }
        }
      },
      textBody: 'Not Interested'
    });
    assert.equal(btnRes.handledByInteractiveButton, true);
    assert.equal(btnRes.autoReplySent, true);
    assert.equal(store.whatsapp_messages[0].message_body, 'Thanks for letting us know, Yuvi.');
  });

  it('prioritizes Interactive Button auto_reply over active automation unexpected-reply handover', async () => {
    const store = getMemoryStore();
    store.automation_versions.push({
      id: 99,
      automation_id: 9,
      definition: {
        steps: [
          {
            id: 'step_1',
            name: 'Intro',
            messageType: 'text',
            isFirst: true,
            content: 'Welcome!',
            buttons: [{ id: 'other_btn', text: 'Support', action: 'next_step' }]
          }
        ],
        fallback: {
          unexpectedReplyLimit: 1,
          handoverMessage: 'I am connecting you with one of our team members right now. Please wait a moment.'
        }
      }
    });
    store.automation_sessions.push({
      id: 900,
      business_id: 2,
      automation_id: 9,
      version_id: 99,
      whatsapp_account_id: 1,
      conversation_id: 20,
      contact_id: 10,
      customer_phone: '919565763089',
      current_step_id: 'step_1',
      status: 'active',
      unexpected_reply_count: 0,
      updated_at: new Date()
    });

    await processWebhookPayload({
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: '1508586992332672' },
                contacts: [{ wa_id: '919565763089', profile: { name: 'Yuvi' } }],
                messages: [
                  {
                    id: 'wamid.inbound_btn_1',
                    from: '919565763089',
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: 'button',
                    button: { payload: 'Interested', text: 'Interested' }
                  }
                ]
              }
            }
          ]
        }
      ]
    });

    const outbound = store.whatsapp_messages.filter((m) => m.direction === 'OUTBOUND');
    assert.equal(outbound.length, 1);
    assert.equal(
      outbound[0].message_body,
      'Thank you Yuvi! Our team will contact you with DRT details shortly.'
    );
  });
});
