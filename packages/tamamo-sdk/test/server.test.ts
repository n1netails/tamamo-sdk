import { describe, expect, it, vi } from 'vitest';
import { TamamoServer, constructWebhookEvent, signWebhookPayload, verifyWebhookSignature, formatGram, toNanograms } from '../src/server';
import { TamamoError } from '../src/errors';

describe('webhook signatures', () => {
  // The same vector as WebhookSignerTest in the API and the example in /docs/payments/webhooks.
  const body = '{"id":"evt_1"}';
  const header = 't=1700000000,v1=c89214b5b5da833daed6f0b8c5bb6bd58cea9022bd80ccc78230f3942d632925';

  it('accepts the documented vector', () => {
    expect(() => verifyWebhookSignature(body, header, 'whsec_test', { now: 1700000010 })).not.toThrow();
    expect(signWebhookPayload(body, 'whsec_test', 1700000000)).toBe(header);
  });

  it('rejects a tampered body, a wrong secret and a replayed timestamp', () => {
    const expectInvalid = (fn: () => void) => {
      try {
        fn();
        throw new Error('did not throw');
      } catch (e) {
        expect((e as TamamoError).code).toBe('WEBHOOK_SIGNATURE_INVALID');
      }
    };
    expectInvalid(() => verifyWebhookSignature('{"id":"evt_2"}', header, 'whsec_test', { now: 1700000010 }));
    expectInvalid(() => verifyWebhookSignature(body, header, 'whsec_other', { now: 1700000010 }));
    expectInvalid(() => verifyWebhookSignature(body, header, 'whsec_test', { now: 1700000000 + 301 }));
    expectInvalid(() => verifyWebhookSignature(body, undefined, 'whsec_test'));
    expectInvalid(() => verifyWebhookSignature(body, 't=1700000000,v1=zz', 'whsec_test', { now: 1700000000 }));
  });

  it('parses a verified event', () => {
    const raw = JSON.stringify({ id: 'evt_9', event: 'payment.confirmed', paymentId: 'pay_1' });
    const event = constructWebhookEvent(raw, signWebhookPayload(raw, 'whsec_x'), 'whsec_x');
    expect(event.event).toBe('payment.confirmed');
    expect(event.paymentId).toBe('pay_1');
  });
});

describe('TamamoServer', () => {
  it('sends the secret key and the idempotency key', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 'pay_1', clientSecret: 's' }), { status: 201 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    await server.payments.create({ productId: 'premium_sword', playerId: 'p1' }, { idempotencyKey: 'order-1' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/api/v1/payments');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer tm_test_sk_' + 'a'.repeat(43));
    expect(headers['Idempotency-Key']).toBe('order-1');
    expect(JSON.parse(init.body as string)).toEqual({ productId: 'premium_sword', playerId: 'p1' });
  });

  it('lists NFT items by holder and project', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ data: [{ address: 'EQitem', listing: null }] }), { status: 200 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    const items = await server.nfts.items({ owner: 'UQholder', project: 'fishing-legends' });
    const [url] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/api/nfts/items?owner=UQholder&project=fishing-legends');
    expect(items[0].address).toBe('EQitem');
  });

  it('uploads a product image as multipart, without a JSON content type', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 'prod_1', imageUrl: 'https://cdn/x.png' }), { status: 200 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    const product = await server.products.setImage('golden_rod', new Uint8Array([137, 80, 78, 71]), 'rod.png');
    expect(product.imageUrl).toBe('https://cdn/x.png');
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/api/v1/products/golden_rod/image');
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get('image')).toBeInstanceOf(Blob);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();

    await server.products.removeImage('golden_rod');
    const [removeUrl, removeInit] = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect(removeUrl).toBe('https://api.test/api/v1/products/golden_rod/image');
    expect(removeInit.method).toBe('DELETE');
  });

  it('surfaces API error codes', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'PAYMENT_EXPIRED', message: 'gone' } }), { status: 409 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch });
    await expect(server.payments.retrieve('pay_x')).rejects.toMatchObject({ code: 'PAYMENT_EXPIRED', status: 409 });
  });

  it('refuses to run in a browser', () => {
    (globalThis as Record<string, unknown>).document = {};
    try {
      expect(() => new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43) })).toThrow(/browser/);
    } finally {
      delete (globalThis as Record<string, unknown>).document;
    }
  });

  it('refuses a publishable key', () => {
    expect(() => new TamamoServer({ secretKey: 'tm_test_pk_abc' })).toThrow(TamamoError);
  });
});

describe('units', () => {
  it('formats and parses GRAM exactly', () => {
    expect(formatGram('5000000000')).toBe('5');
    expect(formatGram('2500000000')).toBe('2.5');
    expect(formatGram(1n)).toBe('0.000000001');
    expect(toNanograms('2.5')).toBe(2500000000n);
    expect(toNanograms('25')).toBe(25000000000n);
    expect(() => toNanograms('0.0000000001')).toThrow();
  });

  it('credits rewards with a reference and reads a player', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ object: 'reward_change', replayed: false }), { status: 200 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    await server.rewards.credit({ playerId: 'p1', amount: '50000000000', reference: 'checkin:p1:2026-12-06' });
    await server.rewards.player('p 1');
    await server.rewards.withdrawals({ status: 'requested' });
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('https://api.test/api/v1/rewards/credits');
    expect(JSON.parse(calls[0][1].body as string)).toEqual({ playerId: 'p1', amount: '50000000000', reference: 'checkin:p1:2026-12-06' });
    expect(calls[1][0]).toBe('https://api.test/api/v1/rewards/players/p%201');
    expect(calls[2][0]).toBe('https://api.test/api/v1/rewards/withdrawals?status=requested');
  });

  it('awards, revokes and lists game badges', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ object: 'list', data: [] }), { status: 200 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    await server.badges.award('boss slayer', { playerId: 'tg_1' });
    await server.badges.revoke('boss-slayer', { telegramId: 7 });
    await server.badges.awards({ playerId: 'tg_1' });
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('https://api.test/api/v1/badges/boss%20slayer/awards');
    expect(JSON.parse(calls[0][1].body as string)).toEqual({ playerId: 'tg_1' });
    expect(calls[1][0]).toBe('https://api.test/api/v1/badges/boss-slayer/awards/revoke');
    expect(JSON.parse(calls[1][1].body as string)).toEqual({ telegramId: 7 });
    expect(calls[2][0]).toBe('https://api.test/api/v1/badges/awards?playerId=tg_1');
  });

  it('makes custom badges and uploads their art', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ object: 'badge', key: 'catch-marlin', imageUrl: null }), { status: 201 }));
    const server = new TamamoServer({ secretKey: 'tm_live_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    await server.badges.create({ key: 'catch-marlin', name: 'Blue Marlin', description: 'Landed a Blue Marlin.' });
    await server.badges.update('catch-marlin', { name: 'Marlin' });
    await server.badges.setImage('catch-marlin', new Uint8Array([137, 80, 78, 71]));
    await server.badges.removeImage('catch-marlin');
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('https://api.test/api/v1/badges');
    expect(calls[0][1].method).toBe('POST');
    expect(JSON.parse(calls[0][1].body as string)).toEqual({ key: 'catch-marlin', name: 'Blue Marlin', description: 'Landed a Blue Marlin.' });
    expect(calls[1][0]).toBe('https://api.test/api/v1/badges/catch-marlin');
    expect(JSON.parse(calls[1][1].body as string)).toEqual({ name: 'Marlin' });
    expect(calls[2][0]).toBe('https://api.test/api/v1/badges/catch-marlin/image');
    expect(calls[2][1].body).toBeInstanceOf(FormData);
    expect((calls[2][1].body as FormData).get('image')).toBeInstanceOf(Blob);
    expect((calls[2][1].headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect(calls[3][0]).toBe('https://api.test/api/v1/badges/catch-marlin/image/remove');
    expect(calls[3][1].method).toBe('POST');
  });

  it('asks for a top-up and reads its status', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ object: 'reward_topup_result', replayed: false }), { status: 200 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    await server.rewards.topup({ playerId: 'p1', wallet: 'UQ_w', amount: '1000000000000', reference: 'topup:p1:1' });
    await server.rewards.topupStatus('rtu_abc');
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('https://api.test/api/v1/rewards/topups');
    expect(calls[0][1].method).toBe('POST');
    expect(JSON.parse(calls[0][1].body as string)).toEqual({ playerId: 'p1', wallet: 'UQ_w', amount: '1000000000000', reference: 'topup:p1:1' });
    expect(calls[1][0]).toBe('https://api.test/api/v1/rewards/topups/rtu_abc');
  });

  it('lists entitlements by wallet and verifies wallet proofs', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ object: 'list', data: [] }), { status: 200 }));
    const server = new TamamoServer({ secretKey: 'tm_test_sk_' + 'a'.repeat(43), fetch, apiBaseUrl: 'https://api.test' });
    await server.entitlements.list({ wallet: 'UQ+w' });
    await server.walletProofs.challenge();
    const proof = { timestamp: 1, domain: { lengthBytes: 3, value: 'a.b' }, payload: 'p', signature: 's' };
    await server.walletProofs.verify({ address: '0:ab', proof, domains: ['a.b'] });
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toBe('https://api.test/api/v1/entitlements?wallet=UQ%2Bw');
    expect(calls[1][0]).toBe('https://api.test/api/v1/wallet-proofs/challenges');
    expect(calls[1][1].method).toBe('POST');
    expect(calls[2][0]).toBe('https://api.test/api/v1/wallet-proofs/verify');
    expect(JSON.parse(calls[2][1].body as string)).toEqual({ address: '0:ab', proof, domains: ['a.b'] });
    await expect(server.entitlements.list({ wallet: 'w', playerId: 'p' })).rejects.toThrow('not both');
  });
});
