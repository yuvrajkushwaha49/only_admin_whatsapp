process.env.NODE_ENV = 'test';
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';
import { checkConnection } from '../src/database/db.js';
import { MetaCloudApiClient } from '../src/modules/whatsapp/metaClient.js';

before(async () => {
  await checkConnection();
});

function withLiveMetaExchange(t, fn) {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAppId = process.env.META_APP_ID;
  const prevAppSecret = process.env.META_APP_SECRET;
  const origGet = axios.get;

  process.env.NODE_ENV = 'development';
  process.env.META_APP_ID = 'test_app_id';
  process.env.META_APP_SECRET = '1234567890abcdef1234567890abcdef';

  t.after(() => {
    axios.get = origGet;
    process.env.NODE_ENV = prevNodeEnv;
    process.env.META_APP_ID = prevAppId;
    process.env.META_APP_SECRET = prevAppSecret;
  });

  return fn();
}

test('MetaCloudApiClient.exchangeCodeForToken omits redirect_uri for JS SDK flow (null)', async (t) => {
  await withLiveMetaExchange(t, async () => {
    const calls = [];
    axios.get = async (url, config) => {
      calls.push({ url, params: config?.params });
      return { data: { access_token: 'tok_js_sdk' } };
    };

    const res = await MetaCloudApiClient.exchangeCodeForToken('code_sdk', null);
    assert.equal(res.access_token, 'tok_js_sdk');
    assert.equal(calls.length, 1);
    assert.equal('redirect_uri' in calls[0].params, false);
  });
});

test('MetaCloudApiClient.exchangeCodeForToken sends redirect_uri for popup OAuth flow', async (t) => {
  await withLiveMetaExchange(t, async () => {
    const calls = [];
    axios.get = async (url, config) => {
      calls.push({ url, params: config?.params });
      return { data: { access_token: 'tok_popup' } };
    };

    const redirectUri = 'https://whatsapp.bhaktisong.fun/whatsapp/callback';
    const res = await MetaCloudApiClient.exchangeCodeForToken('code_popup', redirectUri);
    assert.equal(res.access_token, 'tok_popup');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].params.redirect_uri, redirectUri);
  });
});

test('MetaCloudApiClient.exchangeCodeForToken retries without redirect_uri on Meta redirect_uri mismatch', async (t) => {
  await withLiveMetaExchange(t, async () => {
    const calls = [];
    axios.get = async (url, config) => {
      calls.push({ url, params: config?.params });
      if (calls.length === 1) {
        const err = new Error('Request failed with status code 400');
        err.response = {
          status: 400,
          data: {
            error: {
              message: 'Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request'
            }
          }
        };
        throw err;
      }
      return { data: { access_token: 'tok_retry_no_redirect' } };
    };

    const res = await MetaCloudApiClient.exchangeCodeForToken('code_sdk', 'https://whatsapp.bhaktisong.fun/whatsapp/callback');
    assert.equal(res.access_token, 'tok_retry_no_redirect');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].params.redirect_uri, 'https://whatsapp.bhaktisong.fun/whatsapp/callback');
    assert.equal('redirect_uri' in calls[1].params, false);
  });
});

test('MetaCloudApiClient.exchangeCodeForToken retries with fallback redirect_uri when omitted initially', async (t) => {
  await withLiveMetaExchange(t, async () => {
    process.env.FRONTEND_URL = 'https://whatsapp.bhaktisong.fun';
    const calls = [];
    axios.get = async (url, config) => {
      calls.push({ url, params: config?.params });
      if (calls.length === 1) {
        const err = new Error('Request failed with status code 400');
        err.response = {
          status: 400,
          data: {
            error: {
              message: 'Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request'
            }
          }
        };
        throw err;
      }
      return { data: { access_token: 'tok_retry_with_redirect' } };
    };

    const res = await MetaCloudApiClient.exchangeCodeForToken('code_popup', null);
    assert.equal(res.access_token, 'tok_retry_with_redirect');
    assert.equal(calls.length, 2);
    assert.equal('redirect_uri' in calls[0].params, false);
    assert.equal(calls[1].params.redirect_uri, 'https://whatsapp.bhaktisong.fun/whatsapp/callback');
  });
});

test('MetaCloudApiClient.exchangeCodeForToken only appends secret hint for secret errors', async (t) => {
  await withLiveMetaExchange(t, async () => {
    axios.get = async () => {
      const err = new Error('Request failed with status code 400');
      err.response = {
        status: 400,
        data: { error: { message: 'This authorization code has been used.' } }
      };
      throw err;
    };

    await assert.rejects(
      () => MetaCloudApiClient.exchangeCodeForToken('used_code', null),
      (err) => err.message === 'This authorization code has been used.'
    );

    axios.get = async () => {
      const err = new Error('Request failed with status code 400');
      err.response = {
        status: 400,
        data: { error: { message: 'Error validating client_secret.' } }
      };
      throw err;
    };

    await assert.rejects(
      () => MetaCloudApiClient.exchangeCodeForToken('bad_secret', null),
      (err) => err.message.includes('Please ensure the real Meta App Secret is configured')
    );
  });
});
