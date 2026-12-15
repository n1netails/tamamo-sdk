import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signWebhookPayload } from '@tamamo/sdk/server';
import { createApp } from '../src/server.js';
import { Store } from '../src/store.js';

const SECRET = 'whsec_demo_test_secret';

async function start(fetchImpl) {
  const store = new Store(join(mkdtempSync(join(tmpdir(), 'tamamo-demo-')), 'game.json'));
  const server = createApp({
    TAMAMO_WEBHOOK_SECRET: SECRET,
    TAMAMO_SECRET_KEY: 'tm_test_sk_' + 'a'.repeat(43),
    TAMAMO_API_URL: 'https://tamamo.test',
  }, { store, fetch: fetchImpl });
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { store, base, close: () => new Promise((r) => server.close(r)) };
}

function confirmed(overrides = {}) {
  return {
    id: 'evt_1', event: 'payment.confirmed', paymentId: 'pay_1', externalProductId: 'coins_1000',
    playerId: 'player_a', amount: '2000000000', currency: 'GRAM', ...overrides,
  };
}

async function deliver(base, event, secret = SECRET) {
  const body = JSON.stringify(event);
  return fetch(`${base}/api/tamamo/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Tamamo-Signature': signWebhookPayload(body, secret) },
    body,
  });
}

test('a verified payment.confirmed grants the item', async () => {
  const app = await start();
  try {
    const response = await deliver(app.base, confirmed());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).outcome, 'granted');
    assert.equal(app.store.player('player_a').coins, 1000);
  } finally {
    await app.close();
  }
});

test('the same event delivered twice grants once', async () => {
  const app = await start();
  try {
    await deliver(app.base, confirmed());
    const again = await deliver(app.base, confirmed());
    assert.equal(again.status, 200);
    assert.equal((await again.json()).outcome, 'duplicate_event');
    assert.equal(app.store.player('player_a').coins, 1000);
  } finally {
    await app.close();
  }
});

test('a different event for an already-granted payment grants nothing', async () => {
  const app = await start();
  try {
    await deliver(app.base, confirmed());
    const other = await deliver(app.base, confirmed({ id: 'evt_2' }));
    assert.equal((await other.json()).outcome, 'duplicate_payment');
    assert.equal(app.store.player('player_a').coins, 1000);
  } finally {
    await app.close();
  }
});

test('a bad signature is rejected and grants nothing', async () => {
  const app = await start();
  try {
    const response = await deliver(app.base, confirmed(), 'whsec_wrong');
    assert.equal(response.status, 400);
    assert.equal(app.store.player('player_a').coins, 0);

    const unsigned = await fetch(`${app.base}/api/tamamo/webhook`, { method: 'POST', body: JSON.stringify(confirmed()) });
    assert.equal(unsigned.status, 400);
  } finally {
    await app.close();
  }
});

test('failed and expired payments grant nothing', async () => {
  const app = await start();
  try {
    await deliver(app.base, confirmed({ id: 'evt_f', event: 'payment.failed' }));
    await deliver(app.base, confirmed({ id: 'evt_e', event: 'payment.expired', paymentId: 'pay_2' }));
    assert.equal(app.store.player('player_a').coins, 0);
  } finally {
    await app.close();
  }
});

test('buying creates the payment on the server, for the signed-in player, and never leaks the secret key', async () => {
  const calls = [];
  const fakeTamamo = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: 'pay_9', clientSecret: 'pay_9_secret_x', amountGram: '2' }), { status: 201 });
  };
  const app = await start(fakeTamamo);
  try {
    const login = await fetch(`${app.base}/api/login`, { method: 'POST' });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const playerId = cookie.split('=')[1];

    const response = await fetch(`${app.base}/api/shop/buy`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ productId: 'golden_rod' }),
    });
    assert.deepEqual(await response.json(), { id: 'pay_9', clientSecret: 'pay_9_secret_x' });
    assert.equal(calls[0].url, 'https://tamamo.test/api/v1/payments');
    assert.deepEqual(JSON.parse(calls[0].init.body), { productId: 'golden_rod', playerId });

    const config = await (await fetch(`${app.base}/config`)).text();
    assert.ok(!config.includes('tm_test_sk_'), 'the secret key must never reach the browser');
    assert.ok(!config.includes('whsec_'), 'the webhook secret must never reach the browser');
  } finally {
    await app.close();
  }
});
