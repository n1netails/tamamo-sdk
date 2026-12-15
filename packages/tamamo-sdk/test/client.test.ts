import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tamamo } from '../src/client';
import { TamamoError } from '../src/errors';
import type { Payment } from '../src/types';
import type { WalletAdapter } from '../src/wallet';
import { tonConnectWallet, walletError } from '../src/wallet';

const KEY = 'tm_test_pk_' + 'b'.repeat(32);

function payment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 'pay_1', object: 'payment', status: 'awaiting_wallet', projectId: 'fishing-legends', productId: 'prod_1',
    externalProductId: 'golden_rod', productName: 'Golden Fishing Rod', amount: '5000000000', amountGram: '5',
    currency: 'GRAM', jetton: null, mode: 'test', livemode: false, network: 'testnet', playerId: null, createdVia: 'client',
    metadata: {}, destination: 'UQ...', reference: 'Tamamo pay_1', transaction: null,
    transactionRequest: { validUntil: 1, network: '-3', messages: [{ address: 'UQ...', amount: '5000000000', payload: 'te6' }] },
    failure: null, entitlementId: null, simulated: false, clientSecret: null, expiresAt: '', createdAt: '', updatedAt: '',
    confirmedAt: null, ...overrides,
  };
}

/** A scripted API: a queue of statuses for successive GETs. */
function api(statuses: Payment[]) {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (method === 'POST' && url.endsWith('/client/payments')) {
      return new Response(JSON.stringify(payment({ clientSecret: 'pay_1_secret_x' })), { status: 201 });
    }
    if (method === 'GET') {
      const next = statuses.length > 1 ? statuses.shift()! : statuses[0];
      return new Response(JSON.stringify(next), { status: 200 });
    }
    return new Response(JSON.stringify(payment({ status: url.endsWith('cancel') ? 'cancelled' : 'submitted' })), { status: 200 });
  });
  return { fetch, calls };
}

function wallet(behaviour: 'ok' | 'reject' | 'mainnet' = 'ok'): WalletAdapter {
  return {
    connect: async () => ({ address: '0:abc', chain: behaviour === 'mainnet' ? '-239' : '-3' }),
    sendTransaction: async () => {
      if (behaviour === 'reject') throw walletError(Object.assign(new Error('User rejects'), { name: 'UserRejectsError' }));
      return { boc: 'te6signed' };
    },
  };
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
  delete (globalThis as Record<string, unknown>).Telegram;
});

describe('Tamamo (client)', () => {
  it('refuses a secret key outright', () => {
    expect(() => new Tamamo({ publishableKey: 'tm_live_sk_' + 'a'.repeat(43) })).toThrow(/Secret keys must never be in client code/);
  });

  it('walks every stage and resolves only once the server says confirmed', async () => {
    const { fetch, calls } = api([payment(), payment({ status: 'submitted', transactionRequest: null }),
      payment({ status: 'confirming', transactionRequest: null }), payment({ status: 'confirmed', transactionRequest: null })]);
    const stages: string[] = [];
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet(), fetch, pollIntervalMs: 1 });

    const result = await tamamo.purchase({ productId: 'golden_rod', onStage: (s) => stages.push(s) });

    expect(result.status).toBe('confirmed');
    expect(result.externalProductId).toBe('golden_rod');
    expect(stages).toEqual(['creating_payment', 'connecting_wallet', 'awaiting_wallet_confirmation', 'processing', 'confirmed']);
    expect(calls.some((c) => c.url.endsWith('/submitted') && (c.body as { boc: string }).boc === 'te6signed')).toBe(true);
  });

  it('pays a token payment with the request built for the connected wallet', async () => {
    const token = payment({
      currency: 'JETTON', amount: '150000000000', amountGram: null, transactionRequest: null,
      jetton: { master: 'EQ...', symbol: 'TONFISH', decimals: 9, amountDisplay: '150',
        transactionRequestPath: '/api/v1/client/payments/pay_1/transaction' },
    });
    const request = { validUntil: 1, network: '-3', messages: [{ address: 'EQjw', amount: '50000000', payload: 'te6jetton' }] };
    const calls: Array<{ method: string; url: string; body?: unknown; secret?: string | null }> = [];
    const statuses = [token, payment({ ...token, status: 'confirmed' })];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body ? JSON.parse(init.body as string) : undefined,
        secret: new Headers(init?.headers).get('X-Tamamo-Client-Secret') });
      if (url.endsWith('/transaction')) return new Response(JSON.stringify(request), { status: 200 });
      if (method === 'GET') return new Response(JSON.stringify(statuses.length > 1 ? statuses.shift() : statuses[0]), { status: 200 });
      return new Response(JSON.stringify({ ...token, status: 'submitted' }), { status: 200 });
    });
    const sendTransaction = vi.fn(async () => ({ boc: 'te6signed' }));
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: { ...wallet(), sendTransaction }, fetch, pollIntervalMs: 1 });

    const result = await tamamo.purchase({ payment: { id: 'pay_1', clientSecret: 'pay_1_secret_server' } });

    expect(result.status).toBe('confirmed');
    const asked = calls.find((c) => c.url.endsWith('/transaction'))!;
    expect(asked.body).toEqual({ wallet: '0:abc' });
    expect(asked.secret).toBe('pay_1_secret_server');
    expect(sendTransaction).toHaveBeenCalledWith(request, expect.anything());
  });

  it('pays a payment that mints an NFT with the request signed for the connected wallet', async () => {
    const mint = payment({
      transactionRequest: null,
      nft: { collection: 'EQcollection', buyer: null, transactionRequestPath: '/api/v1/client/payments/pay_1/transaction' },
    });
    const request = { validUntil: 1, network: '-3', messages: [{ address: 'EQcollection', amount: '5100000000', payload: 'te6mint' }] };
    const calls: Array<{ method: string; url: string; body?: unknown }> = [];
    const statuses = [mint, payment({ ...mint, status: 'confirmed' })];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body ? JSON.parse(init.body as string) : undefined });
      if (url.endsWith('/transaction')) return new Response(JSON.stringify(request), { status: 200 });
      if (method === 'GET') return new Response(JSON.stringify(statuses.length > 1 ? statuses.shift() : statuses[0]), { status: 200 });
      return new Response(JSON.stringify({ ...mint, status: 'submitted' }), { status: 200 });
    });
    const sendTransaction = vi.fn(async () => ({ boc: 'te6signed' }));
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: { ...wallet(), sendTransaction }, fetch, pollIntervalMs: 1 });

    const result = await tamamo.purchase({ payment: { id: 'pay_1', clientSecret: 'pay_1_secret_server' } });

    expect(result.status).toBe('confirmed');
    expect(calls.find((c) => c.url.endsWith('/transaction'))!.body).toEqual({ wallet: '0:abc' });
    expect(sendTransaction).toHaveBeenCalledWith(request, expect.anything());
  });

  it('cancels a token payment the wallet cannot afford, before the wallet is asked', async () => {
    const token = payment({ currency: 'JETTON', transactionRequest: null });
    const calls: string[] = [];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/transaction')) {
        return new Response(JSON.stringify({ error: { code: 'INSUFFICIENT_BALANCE', message: 'holds 20' } }), { status: 409 });
      }
      return new Response(JSON.stringify(token), { status: 200 });
    });
    const sendTransaction = vi.fn(async () => ({ boc: 'x' }));
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: { ...wallet(), sendTransaction }, fetch });
    const error = await tamamo.purchase({ payment: { id: 'pay_1', clientSecret: 's' } }).catch((e: TamamoError) => e);
    expect(error.code).toBe('INSUFFICIENT_BALANCE');
    expect(error.playerMessage).toMatch(/enough of this token/);
    expect(sendTransaction).not.toHaveBeenCalled();
    expect(calls.some((c) => c.endsWith('/cancel'))).toBe(true);
  });

  it('sends the currency when the client creates the payment', async () => {
    const { fetch, calls } = api([payment(), payment({ status: 'confirmed', transactionRequest: null })]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet(), fetch, pollIntervalMs: 1 });
    await tamamo.purchase({ productId: 'golden_rod', currency: 'TONFISH' });
    const create = calls.find((c) => c.method === 'POST' && c.url.endsWith('/client/payments'))!;
    expect((create.body as { currency: string }).currency).toBe('TONFISH');
  });

  it('cancels the payment and reports WALLET_REJECTED when the player says no', async () => {
    const { fetch, calls } = api([payment()]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet('reject'), fetch });
    await expect(tamamo.purchase({ productId: 'golden_rod' })).rejects.toMatchObject({ code: 'WALLET_REJECTED' });
    expect(calls.some((c) => c.url.endsWith('/cancel'))).toBe(true);
  });

  it('stops before signing when the wallet is on the wrong network', async () => {
    const { fetch } = api([payment()]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet('mainnet'), fetch });
    await expect(tamamo.purchase({ productId: 'golden_rod' })).rejects.toMatchObject({ code: 'NETWORK_MISMATCH' });
  });

  it('reports an expired payment', async () => {
    const { fetch } = api([payment(), payment({ status: 'expired', transactionRequest: null })]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet(), fetch, pollIntervalMs: 1 });
    await expect(tamamo.purchase({ productId: 'golden_rod' })).rejects.toMatchObject({ code: 'PAYMENT_EXPIRED' });
  });

  it('reports an underpayment with the server failure code', async () => {
    const { fetch } = api([payment(), payment({ status: 'failed', transactionRequest: null,
      failure: { code: 'TRANSACTION_MISMATCH', message: 'short' } })]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet(), fetch, pollIntervalMs: 1 });
    const error = await tamamo.purchase({ productId: 'golden_rod' }).catch((e: TamamoError) => e);
    expect(error.code).toBe('TRANSACTION_MISMATCH');
    expect(error.playerMessage).not.toMatch(/blockchain|nanogram|BOC/i);
  });

  it('never asks the wallet again for a payment that is already signed', async () => {
    const { fetch } = api([payment({ status: 'submitted', transactionRequest: null }),
      payment({ status: 'confirmed', transactionRequest: null })]);
    const sendTransaction = vi.fn(async () => ({ boc: 'te6again' }));
    const stages: string[] = [];
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: { ...wallet(), sendTransaction }, fetch, pollIntervalMs: 1 });

    const result = await tamamo.purchase({ payment: { id: 'pay_1', clientSecret: 'pay_1_secret_server' }, onStage: (s) => stages.push(s) });

    expect(result.status).toBe('confirmed');
    expect(sendTransaction).not.toHaveBeenCalled();
    expect(stages).toEqual(['creating_payment', 'processing', 'confirmed']);
  });

  it('uses a payment the game server created', async () => {
    const { fetch, calls } = api([payment(), payment({ status: 'confirmed', transactionRequest: null })]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet(), fetch, pollIntervalMs: 1 });
    await tamamo.purchase({ payment: { id: 'pay_1', clientSecret: 'pay_1_secret_server' } });
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/client/payments'))).toBe(false);
  });

  it('will not start a GRAM purchase inside a Telegram Mini App', async () => {
    (globalThis as Record<string, unknown>).document = {};
    (globalThis as Record<string, unknown>).Telegram = { WebApp: { initData: 'query_id=1' } };
    const { fetch, calls } = api([payment()]);
    const tamamo = new Tamamo({ publishableKey: KEY, wallet: wallet(), fetch });
    await expect(tamamo.purchase({ productId: 'golden_rod' })).rejects.toMatchObject({ code: 'TELEGRAM_STARS_REQUIRED' });
    expect(calls).toHaveLength(0);
  });

  it('disconnects a wallet that never answers, and leaves the payment open', async () => {
    vi.useFakeTimers();
    try {
      const { fetch, calls } = api([payment()]);
      const disconnect = vi.fn(async () => undefined);
      const silent: WalletAdapter = { ...wallet(), sendTransaction: () => new Promise(() => undefined), disconnect };
      const stages: string[] = [];
      const tamamo = new Tamamo({ publishableKey: KEY, wallet: silent, fetch });
      const outcome = tamamo.purchase({ productId: 'golden_rod', walletResponseTimeoutMs: 10_000, onStage: (s) => stages.push(s) })
        .catch((e: TamamoError) => e);

      await vi.advanceTimersByTimeAsync(9_000);
      expect(disconnect).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);

      expect(await outcome).toMatchObject({ code: 'WALLET_NO_RESPONSE' });
      expect(disconnect).toHaveBeenCalledOnce();
      expect(stages.at(-1)).toBe('failed');
      // an approval that still lands must confirm, so the payment is not cancelled
      expect(calls.some((c) => c.url.endsWith('/cancel'))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not count time the player spends in their wallet app', async () => {
    vi.useFakeTimers();
    const doc = { visibilityState: 'visible' };
    (globalThis as Record<string, unknown>).document = doc;
    try {
      const { fetch } = api([payment()]);
      const disconnect = vi.fn(async () => undefined);
      const silent: WalletAdapter = { ...wallet(), sendTransaction: () => new Promise(() => undefined), disconnect };
      const tamamo = new Tamamo({ publishableKey: KEY, wallet: silent, fetch });
      const outcome = tamamo.purchase({ productId: 'golden_rod', walletResponseTimeoutMs: 60_000 }).catch((e: TamamoError) => e);

      doc.visibilityState = 'hidden';
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(disconnect).not.toHaveBeenCalled();

      doc.visibilityState = 'visible';
      await vi.advanceTimersByTimeAsync(61_000);
      expect(await outcome).toMatchObject({ code: 'WALLET_NO_RESPONSE' });
    } finally {
      vi.useRealTimers();
    }
  });

  describe('a wallet flow that ends after the request reached the wallet', () => {
    /** Hands the request to the "wallet", then fails the way TON Connect UI does when its sheet is closed. */
    const sheetClosed = (asked: { count: number }): WalletAdapter => ({
      ...wallet(),
      sendTransaction: async (_request, hooks) => {
        asked.count++;
        hooks?.onRequestSent?.();
        throw walletError(Object.assign(new Error('Transaction was not sent'), { name: 'TonConnectUIError' }));
      },
    });

    function memoryStorage() {
      const items = new Map<string, string>();
      (globalThis as Record<string, unknown>).localStorage = {
        getItem: (k: string) => items.get(k) ?? null,
        setItem: (k: string, v: string) => void items.set(k, v),
        removeItem: (k: string) => void items.delete(k),
      };
    }

    afterEach(() => {
      delete (globalThis as Record<string, unknown>).localStorage;
    });

    it('confirms a transfer approved as the sheet closed, without asking again or cancelling', async () => {
      const { fetch, calls } = api([payment(), payment(), payment(), payment({ status: 'confirmed', transactionRequest: null })]);
      const asked = { count: 0 };
      const stages: string[] = [];
      const tamamo = new Tamamo({ publishableKey: KEY, wallet: sheetClosed(asked), fetch, pollIntervalMs: 1 });

      const result = await tamamo.purchase({ productId: 'golden_rod', onStage: (s) => stages.push(s) });

      expect(result.status).toBe('confirmed');
      expect(asked.count).toBe(1);
      expect(stages).not.toContain('failed');
      expect(calls.some((c) => c.url.endsWith('/cancel'))).toBe(false);
    });

    it('reports WALLET_PENDING, not a failure that cost nothing, when no transfer arrives in time', async () => {
      const { fetch, calls } = api([payment()]);
      const tamamo = new Tamamo({ publishableKey: KEY, wallet: sheetClosed({ count: 0 }), fetch, pollIntervalMs: 1 });

      const error = await tamamo.purchase({ productId: 'golden_rod', lateApprovalTimeoutMs: 30 }).catch((e: TamamoError) => e);

      expect(error).toMatchObject({ code: 'WALLET_PENDING' });
      expect((error as TamamoError).playerMessage).toMatch(/don't pay again/);
      expect(calls.some((c) => c.url.endsWith('/cancel'))).toBe(false);
    });

    it('still fails at once when the request never reached the wallet', async () => {
      const { fetch } = api([payment()]);
      const broken: WalletAdapter = { ...wallet(), sendTransaction: async () => { throw walletError(new Error('boom')); } };
      const tamamo = new Tamamo({ publishableKey: KEY, wallet: broken, fetch, pollIntervalMs: 1 });
      await expect(tamamo.purchase({ productId: 'golden_rod' })).rejects.toMatchObject({ code: 'WALLET_ERROR' });
    });

    it('after a reload, waits for the request already in the wallet before sending another', async () => {
      memoryStorage();
      const handle = { id: 'pay_1', clientSecret: 'pay_1_secret_x' };
      const first = new Tamamo({ publishableKey: KEY, wallet: sheetClosed({ count: 0 }), fetch: api([payment()]).fetch, pollIntervalMs: 1 });
      await first.purchase({ payment: handle, lateApprovalTimeoutMs: 10 }).catch(() => undefined);

      // the page reloads; the player taps buy again and gets the same payment back
      const asked = { count: 0 };
      const { fetch } = api([payment(), payment(), payment({ status: 'confirmed', transactionRequest: null })]);
      const again = new Tamamo({ publishableKey: KEY, wallet: sheetClosed(asked), fetch, pollIntervalMs: 1 });
      const result = await again.purchase({ payment: handle, lateApprovalTimeoutMs: 60_000 });

      expect(result.status).toBe('confirmed');
      expect(asked.count).toBe(0);
    });

    it('asks the wallet again once that request has had its time', async () => {
      memoryStorage();
      const handle = { id: 'pay_1', clientSecret: 'pay_1_secret_x' };
      const asked = { count: 0 };
      const tamamo = new Tamamo({ publishableKey: KEY, wallet: sheetClosed(asked), fetch: api([payment()]).fetch, pollIntervalMs: 1 });
      await tamamo.purchase({ payment: handle, lateApprovalTimeoutMs: 10 }).catch(() => undefined);
      await tamamo.purchase({ payment: handle, lateApprovalTimeoutMs: 10 }).catch(() => undefined);
      expect(asked.count).toBe(2);
    });

    it('passes onRequestSent through TON Connect UI and keeps its "not sent" error a plain wallet error', async () => {
      const ui = {
        connected: true,
        account: { address: '0:abc', chain: '-3' },
        openModal: () => undefined,
        onStatusChange: () => () => undefined,
        sendTransaction: vi.fn(async (_tx: unknown, options?: { onRequestSent?: (redirect: () => void) => void }) => {
          options?.onRequestSent?.(() => undefined);
          throw Object.assign(new Error('[TON_CONNECT_SDK_ERROR] TonConnectUIError Transaction was not sent'), { name: 'TonConnectUIError' });
        }),
      };
      const sent = vi.fn();
      const error = await tonConnectWallet(ui).sendTransaction(payment().transactionRequest!, { onRequestSent: sent })
        .catch((e: TamamoError) => e);
      expect(sent).toHaveBeenCalledOnce();
      expect(error).toMatchObject({ code: 'WALLET_ERROR' });
    });
  });

  it('maps wallet errors to stable codes', () => {
    expect(walletError(new Error('Insufficient balance')).code).toBe('INSUFFICIENT_FUNDS');
    expect(walletError(new Error('boom')).code).toBe('WALLET_ERROR');
  });
});
