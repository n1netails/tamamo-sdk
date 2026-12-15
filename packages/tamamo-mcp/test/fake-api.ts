/**
 * A small stand-in for the Tamamo API's test mode, enough for the tools' round trip: products,
 * payments, simulation and entitlements. Shapes follow public/docs/payments/api-reference.md.
 */
export interface FakeApi {
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  requests: { method: string; path: string; headers: Headers }[];
  products: Record<string, unknown>[];
}

export function fakeApi(options: { mode?: 'test' | 'live'; ready?: boolean } = {}): FakeApi {
  const mode = options.mode ?? 'test';
  const products: Record<string, any>[] = [{
    id: 'prod_REAL', object: 'product', externalProductId: 'golden_rod', name: 'Golden Rod', description: null,
    pricing: 'gram', price: '5000000000', priceGram: '5', status: 'active', metadata: {},
  }];
  const payments = new Map<string, Record<string, any>>();
  const entitlements: Record<string, any>[] = [];
  const requests: FakeApi['requests'] = [];
  let seq = 0;

  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fail = (status: number, code: string, message: string) => reply(status, { error: { code, message } });
  const findProduct = (id: string) => products.find((p) => p.id === id || p.externalProductId === id);

  const fetch = async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    requests.push({ method, path: url.pathname + url.search, headers });
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const path = url.pathname;

    if (path === '/api/v1/status') {
      return reply(200, { paymentsEnabled: true, modes: ['live', 'test'], currency: 'GRAM' });
    }
    if (!/^Bearer tm_(test|live)_sk_/.test(headers.get('Authorization') ?? '')) {
      return fail(401, 'INVALID_API_KEY', 'Unknown key.');
    }
    if (path === '/api/v1/project') {
      return reply(200, { id: 'fishing', name: 'Fishing', mode, readyForPayments: options.ready ?? true,
        receivingWallet: options.ready === false ? null : '0QAtest', jetton: null });
    }
    if (path === '/api/v1/products' && method === 'GET') {
      const all = url.searchParams.get('includeArchived') === 'true';
      return reply(200, { object: 'list', data: products.filter((p) => all || p.status === 'active') });
    }
    if (path === '/api/v1/products' && method === 'POST') {
      const nano = (BigInt(body.priceGram.split('.')[0]) * 1_000_000_000n
        + BigInt((body.priceGram.split('.')[1] ?? '').padEnd(9, '0'))).toString();
      const product = { id: `prod_${++seq}`, object: 'product', externalProductId: body.externalProductId ?? `prod_${seq}`,
        name: body.name, description: body.description ?? null, pricing: 'gram', price: nano, priceGram: body.priceGram,
        status: 'active', metadata: body.metadata ?? {} };
      products.push(product);
      return reply(201, product);
    }
    let m = /^\/api\/v1\/products\/([^/]+)(\/archive)?$/.exec(path);
    if (m) {
      const product = findProduct(decodeURIComponent(m[1]));
      if (!product) return fail(404, 'INVALID_PRODUCT', 'No such product.');
      if (m[2]) product.status = 'archived';
      return reply(200, product);
    }
    if (path === '/api/v1/payments' && method === 'POST') {
      const product = findProduct(body.productId);
      if (!product || product.status !== 'active') return fail(404, 'INVALID_PRODUCT', 'No active product.');
      const payment = { id: `pay_${++seq}`, object: 'payment', status: 'awaiting_wallet', mode, productId: product.id,
        externalProductId: product.externalProductId, productName: product.name, amount: product.price,
        amountGram: product.priceGram, currency: 'GRAM', playerId: body.playerId ?? null, reference: `Tamamo pay_${seq}`,
        failure: null, entitlementId: null, simulated: false, expiresAt: '2026-12-14T06:00:00Z', confirmedAt: null,
        clientSecret: 'secret' };
      payments.set(payment.id, payment);
      return reply(201, payment);
    }
    m = /^\/api\/v1\/payments\/([^/]+)$/.exec(path);
    if (m) {
      const payment = payments.get(m[1]);
      return payment ? reply(200, payment) : fail(404, 'PAYMENT_NOT_FOUND', 'No such payment.');
    }
    m = /^\/api\/v1\/test\/payments\/([^/]+)\/simulate$/.exec(path);
    if (m) {
      if (mode !== 'test') return fail(403, 'TEST_MODE_ONLY', 'Live keys cannot simulate.');
      const payment = payments.get(m[1]);
      if (!payment) return fail(404, 'PAYMENT_NOT_FOUND', 'No such payment.');
      payment.simulated = true;
      if (body.outcome === 'confirm') {
        const entitlement = { id: `ent_${++seq}`, object: 'entitlement', paymentId: payment.id, productId: payment.productId,
          externalProductId: payment.externalProductId, playerId: payment.playerId, mode, grantedAt: '2026-12-14T05:30:00Z',
          revokedAt: null, wallet: null };
        entitlements.unshift(entitlement);
        Object.assign(payment, { status: 'confirmed', entitlementId: entitlement.id, confirmedAt: '2026-12-14T05:30:00Z' });
      } else if (body.outcome === 'underpay') {
        Object.assign(payment, { status: 'failed', failure: { code: 'TRANSACTION_MISMATCH', message: 'Underpaid.' } });
      } else if (body.outcome === 'expire') {
        payment.status = 'expired';
      } else {
        payment.status = 'confirming';
      }
      return reply(200, payment);
    }
    if (path === '/api/v1/entitlements') {
      const player = url.searchParams.get('playerId');
      return reply(200, { object: 'list', data: entitlements.filter((e) => !player || e.playerId === player) });
    }
    return fail(404, 'NOT_FOUND', `fake API has no ${method} ${path}`);
  };

  return { fetch, requests, products };
}
