import { createHmac, timingSafeEqual } from 'node:crypto';
import { TamamoError } from './errors.js';
import { DEFAULT_API_BASE_URL, call, resolveFetch, type FetchLike, type HttpOptions } from './http.js';
import type {
  Badge, BadgeAward, BadgeInput, BadgeRevocation, Entitlement, List, NftItem, Payment, PaymentStatus, Product, RewardChange, RewardPlayer, RewardTopup, RewardTopupResult,
  RewardWithdrawal,
  RewardWithdrawalResult, RewardWithdrawalStatus, TonProofInput, TransactionRequest, WalletProof,
  WalletProofChallenge, WebhookEvent,
} from './types.js';

export * from './types.js';
export { TamamoError } from './errors.js';

export interface TamamoServerOptions {
  /** `tm_test_sk_...` or `tm_live_sk_...`, from an environment variable (TAMAMO_SECRET_KEY). Server only. */
  secretKey: string;
  apiBaseUrl?: string;
  fetch?: FetchLike;
}

export interface ProductInput {
  externalProductId?: string;
  name?: string;
  description?: string;
  /** Nanograms as a string: "5000000000" is 5 GRAM. Give this or priceGram. */
  price?: string;
  /** GRAM as a decimal string: "5" or "2.5". */
  priceGram?: string;
  /**
   * A price in a national currency instead of GRAM, e.g. "4.99" with fiatCurrency "USD". Converted
   * to GRAM at the market rate each time a payment is created. Where the deployment enables it.
   */
  fiatPrice?: string;
  /** ISO 4217 code for fiatPrice, e.g. "USD", "EUR", "JPY". */
  fiatCurrency?: string;
  /**
   * A second price in your project's token, in its base units: "150000000000" is 150 tokens with 9
   * decimals. Give this or jettonPriceTokens; "" removes the token price.
   */
  jettonPrice?: string;
  /** The same as a decimal in the token, e.g. "150"; needs the project's token chosen in the dashboard. */
  jettonPriceTokens?: string;
  /**
   * Instead of a fixed token price: how much cheaper than the GRAM price, e.g. "25" for 25% off.
   * Each payment converts the product's GRAM price (a fiat price is quoted in GRAM first) at the
   * token's pool price and takes the discount off, so the token price follows the market. When the
   * pool is too thin or its price is stale, a token payment fails with PRICE_UNAVAILABLE. Where the
   * deployment enables it.
   */
  jettonDiscountPercent?: string;
  status?: 'active' | 'archived';
  metadata?: Record<string, unknown>;
}

export interface CreatePaymentInput {
  /** A `prod_...` id or your externalProductId. */
  productId: string;
  /** Your authenticated player's id. Returned in the webhook so you know whom to grant. */
  playerId?: string;
  metadata?: Record<string, unknown>;
  /**
   * What the player pays in: "GRAM" (the default), or "JETTON" / your token's symbol to charge the
   * product's token price. Never the amount - both prices come from the product.
   */
  currency?: string;
}

/**
 * The server-side Tamamo client. Use it from your game's backend only.
 *
 * ```ts
 * const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });
 * const payment = await tamamo.payments.create({ productId: 'premium_sword', playerId: user.id });
 * // send payment.id and payment.clientSecret to the game client
 * ```
 */
export class TamamoServer {
  private readonly http: HttpOptions;

  constructor(options: TamamoServerOptions) {
    if (typeof (globalThis as { document?: unknown }).document !== 'undefined') {
      throw new TamamoError('SECRET_KEY_IN_CLIENT',
        'TamamoServer was constructed in a browser. Secret keys must stay on your server; use `Tamamo` ' +
          'with a publishable key in client code.');
    }
    if (!options?.secretKey || !/^tm_(test|live)_sk_/.test(options.secretKey)) {
      throw new TamamoError('CONFIGURATION_ERROR',
        'TamamoServer needs secretKey: tm_test_sk_... or tm_live_sk_... (set TAMAMO_SECRET_KEY).');
    }
    this.http = {
      apiBaseUrl: options.apiBaseUrl ?? DEFAULT_API_BASE_URL,
      key: options.secretKey,
      fetch: resolveFetch(options.fetch),
    };
  }

  /** The project and mode this key is for, and whether a receiving wallet is set. */
  project(): Promise<{
    id: string; name: string; mode: 'test' | 'live'; readyForPayments: boolean; receivingWallet: string | null;
    /** The token this mode accepts beside GRAM, or null. */
    jetton: { master: string; symbol: string; decimals: number } | null;
  }> {
    return call(this.http, 'GET', '/api/v1/project');
  }

  readonly products = {
    list: async (options: { includeArchived?: boolean } = {}): Promise<Product[]> =>
      (await call<List<Product>>(this.http, 'GET',
        `/api/v1/products${options.includeArchived ? '?includeArchived=true' : ''}`)).data,
    create: (input: ProductInput): Promise<Product> => call(this.http, 'POST', '/api/v1/products', input),
    retrieve: (id: string): Promise<Product> => call(this.http, 'GET', `/api/v1/products/${encodeURIComponent(id)}`),
    update: (id: string, input: ProductInput): Promise<Product> =>
      call(this.http, 'PATCH', `/api/v1/products/${encodeURIComponent(id)}`, input),
    archive: (id: string): Promise<Product> =>
      call(this.http, 'POST', `/api/v1/products/${encodeURIComponent(id)}/archive`),
    /**
     * Sets or replaces the product's picture - a PNG or JPEG, at least 64x64. Tamamo re-encodes it
     * and serves it itself; the returned product's `imageUrl` is where.
     *
     * ```ts
     * await tamamo.products.setImage('golden_rod', await readFile('art/golden-rod.png'));
     * ```
     */
    setImage: (id: string, image: Blob | ArrayBuffer | Uint8Array, filename = 'image.png'): Promise<Product> => {
      const form = new FormData();
      const blob = image instanceof Blob ? image : new Blob([image as BlobPart]);
      form.append('image', blob, filename);
      return call(this.http, 'POST', `/api/v1/products/${encodeURIComponent(id)}/image`, form);
    },
    removeImage: (id: string): Promise<Product> =>
      call(this.http, 'DELETE', `/api/v1/products/${encodeURIComponent(id)}/image`),
  };

  readonly payments = {
    /**
     * Pass an idempotencyKey (e.g. your own order id) so a retried request cannot create two payments.
     * The response includes `clientSecret`: send `id` and `clientSecret` to the game client.
     */
    create: (input: CreatePaymentInput, options: { idempotencyKey?: string } = {}): Promise<Payment> =>
      call(this.http, 'POST', '/api/v1/payments', input,
        options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
    /** Checks the chain first when the payment is still open. */
    retrieve: (id: string): Promise<Payment> => call(this.http, 'GET', `/api/v1/payments/${encodeURIComponent(id)}`),
    list: async (params: { status?: PaymentStatus; playerId?: string; page?: number; limit?: number } = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => v !== undefined && query.set(k, String(v)));
      return call<List<Payment>>(this.http, 'GET', `/api/v1/payments${query.size ? `?${query}` : ''}`);
    },
    cancel: (id: string): Promise<Payment> =>
      call(this.http, 'POST', `/api/v1/payments/${encodeURIComponent(id)}/cancel`),
    /**
     * A token payment's TON Connect request, for the wallet that will pay. Only needed when you
     * drive the wallet yourself; `Tamamo.purchase()` does this for you.
     */
    transaction: (id: string, wallet: string): Promise<TransactionRequest> =>
      call(this.http, 'POST', `/api/v1/payments/${encodeURIComponent(id)}/transaction`, { wallet }),
  };

  readonly entitlements = {
    /**
     * What a player owns, or what a wallet paid for (one or the other). Use it to restore purchases,
     * including ones made on your Tamamogram page. List by `wallet` only after
     * `walletProofs.verify` has shown the player controls it.
     */
    list: async (params: { playerId?: string; wallet?: string } = {}): Promise<Entitlement[]> => {
      if (params.playerId && params.wallet) {
        throw new TamamoError('CONFIGURATION_ERROR', 'List entitlements by playerId or by wallet, not both.');
      }
      const query = params.wallet ? `?wallet=${encodeURIComponent(params.wallet)}`
        : params.playerId ? `?playerId=${encodeURIComponent(params.playerId)}` : '';
      return (await call<List<Entitlement>>(this.http, 'GET', `/api/v1/entitlements${query}`)).data;
    },
  };

  /**
   * Game items minted as NFTs, as Tamamogram indexes them from the chain. Public data: anyone can
   * read who holds which item. Use it with a proven wallet (`walletProofs`) to restore items a
   * player holds - an NFT moves with its holder, so check again rather than granting it for good.
   */
  readonly nfts = {
    /**
     * Items in the marketplace's network, newest first, by project slug and/or holder. With
     * neither, every project's items. Each carries its active listing, or null; an item that is
     * listed is held by its sale contract, so `owner` is then the sale's address.
     */
    items: async (params: { owner?: string; project?: string; limit?: number } = {}): Promise<NftItem[]> => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => v !== undefined && query.set(k, String(v)));
      return (await call<{ data: NftItem[] }>(this.http, 'GET',
        `/api/nfts/items${query.size ? `?${query}` : ''}`)).data;
    },
  };

  /**
   * Proof that a player controls a wallet, with TON Connect's `ton_proof`. Ask for a challenge,
   * hand its payload to TON Connect (`setConnectRequestParameters({ state: 'ready', value: { tonProof:
   * payload } })`), then verify what the wallet returns. `domains` are the hosts your game is served
   * from: a proof signed for any other site is refused.
   */
  readonly walletProofs = {
    challenge: (): Promise<WalletProofChallenge> =>
      call(this.http, 'POST', '/api/v1/wallet-proofs/challenges'),
    verify: (input: { address: string; proof: TonProofInput; domains: string[] }): Promise<WalletProof> =>
      call(this.http, 'POST', '/api/v1/wallet-proofs/verify', input),
  };

  /**
   * Tamamo Rewards: a ledger of what players earned from the project's rewards pool, in the token
   * the project accepts. Call only from your server - a game client crediting itself is the abuse
   * this exists to prevent. Amounts are the token's base units as strings. Every call takes a
   * `reference` (your own id for the change): a retry with the same reference is recorded once.
   *
   * ```ts
   * await tamamo.rewards.credit({ playerId: user.id, amount: '50000000000', reference: `checkin:${user.id}:${day}` });
   * const { balance } = await tamamo.rewards.player(user.id);
   * ```
   */
  readonly rewards = {
    /** Gives a player tokens they earned, within the pool's daily caps and what its wallet holds. */
    credit: (input: { playerId: string; amount: string; reference: string; reason?: string }): Promise<RewardChange> =>
      call(this.http, 'POST', '/api/v1/rewards/credits', input),
    /**
     * The player pays with earned tokens: by `productId` (its token price) or by `amount`. No tokens
     * move and no entitlement is created - grant the item yourself when this resolves.
     */
    spend: (input: { playerId: string; reference: string; productId?: string; amount?: string; reason?: string }):
      Promise<RewardChange> => call(this.http, 'POST', '/api/v1/rewards/spends', input),
    /** Asks for earned tokens on chain, paid by the project owner after the pool's delay. Default: the whole balance. */
    withdraw: (input: { playerId: string; address: string; reference: string; amount?: string }):
      Promise<RewardWithdrawalResult> => call(this.http, 'POST', '/api/v1/rewards/withdrawals', input),
    /** Takes back a withdrawal that has not been paid yet. */
    cancelWithdrawal: (id: string): Promise<RewardWithdrawalResult> =>
      call(this.http, 'POST', `/api/v1/rewards/withdrawals/${encodeURIComponent(id)}/cancel`),
    withdrawals: async (params: { status?: RewardWithdrawalStatus; limit?: number } = {}): Promise<RewardWithdrawal[]> => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => v !== undefined && query.set(k, String(v)));
      return (await call<List<RewardWithdrawal>>(this.http, 'GET',
        `/api/v1/rewards/withdrawals${query.size ? `?${query}` : ''}`)).data;
    },
    /** A player's balance, today's earnings against the cap, and recent history. */
    player: (playerId: string): Promise<RewardPlayer> =>
      call(this.http, 'GET', `/api/v1/rewards/players/${encodeURIComponent(playerId)}`),
    /**
     * The player adds tokens from their own wallet (`wallet`, as TON Connect reports it). Returns the
     * transfer for that wallet to sign: straight into the pool wallet, never through you. The balance
     * grows once Tamamo reads it arriving on chain - poll {@link topupStatus}. Off unless the
     * deployment enables top-ups (`RewardPlayer.topups`).
     */
    topup: (input: { playerId: string; wallet: string; amount: string; reference: string }): Promise<RewardTopupResult> =>
      call(this.http, 'POST', '/api/v1/rewards/topups', input),
    /** A top-up by id: `credited` once the tokens arrived. */
    topupStatus: (id: string): Promise<RewardTopup> =>
      call(this.http, 'GET', `/api/v1/rewards/topups/${encodeURIComponent(id)}`),
  };

  /**
   * Game badges: make your game's badges and award them. Players see them on their Tamamo profile.
   * Call only from your server. Name the player with `playerId` (in your site player id format,
   * such as `tg_123`) or `telegramId`. Awarding twice is recorded once. Test keys make test awards,
   * which never show on profiles. Badges themselves belong to the game, so a test key and a live key
   * make and change the same ones.
   *
   * ```ts
   * await tamamo.badges.create({ key: 'boss-slayer', name: 'Boss Slayer', description: 'Beat the final boss.' });
   * await tamamo.badges.setImage('boss-slayer', await readFile('art/boss-slayer.png'));
   * await tamamo.badges.award('boss-slayer', { playerId: `tg_${user.telegramId}` });
   * ```
   */
  readonly badges = {
    /** Your game's badges, generic and custom. */
    list: async (): Promise<Badge[]> =>
      (await call<{ object: 'list'; data: Badge[] }>(this.http, 'GET', '/api/v1/badges')).data,
    /**
     * Makes a custom badge. Keys are up to 40 lowercase letters, digits, `-` and `_`. Counts toward the
     * game's custom badge limit, archived badges included.
     */
    create: (input: BadgeInput): Promise<Badge> => call(this.http, 'POST', '/api/v1/badges', input),
    /** Renames or redescribes a custom badge; a field left out keeps its value. */
    update: (key: string, input: { name?: string; description?: string }): Promise<Badge> =>
      call(this.http, 'POST', `/api/v1/badges/${encodeURIComponent(key)}`, input),
    /**
     * Sets or replaces the badge's art: a PNG or JPEG. Tamamo re-encodes it and serves it itself.
     * Uploads share the game's hourly picture allowance with product images.
     */
    setImage: (key: string, image: Blob | ArrayBuffer | Uint8Array, filename = 'badge.png'): Promise<Badge> => {
      const form = new FormData();
      const blob = image instanceof Blob ? image : new Blob([image as BlobPart]);
      form.append('image', blob, filename);
      return call(this.http, 'POST', `/api/v1/badges/${encodeURIComponent(key)}/image`, form);
    },
    removeImage: (key: string): Promise<Badge> =>
      call(this.http, 'POST', `/api/v1/badges/${encodeURIComponent(key)}/image/remove`),
    /** Gives a player a custom badge. `created` is false when they already had it. */
    award: (key: string, player: { playerId?: string; telegramId?: number }): Promise<BadgeAward> =>
      call(this.http, 'POST', `/api/v1/badges/${encodeURIComponent(key)}/awards`, player),
    /** Takes a custom badge back, and with it any unpaid GRAM claim for it. */
    revoke: (key: string, player: { playerId?: string; telegramId?: number }): Promise<BadgeRevocation> =>
      call(this.http, 'POST', `/api/v1/badges/${encodeURIComponent(key)}/awards/revoke`, player),
    /** The badges a player has from your game. */
    awards: async (player: { playerId?: string; telegramId?: number }): Promise<BadgeAward[]> => {
      const query = new URLSearchParams();
      if (player.playerId !== undefined) query.set('playerId', player.playerId);
      if (player.telegramId !== undefined) query.set('telegramId', String(player.telegramId));
      return (await call<{ object: 'list'; data: BadgeAward[] }>(this.http, 'GET',
        `/api/v1/badges/awards${query.size ? `?${query}` : ''}`)).data;
    },
  };

  /** Test mode only: settle a payment without a wallet. Sends real webhooks. */
  readonly test = {
    simulate: (paymentId: string, outcome: 'confirm' | 'confirm_delayed' | 'underpay' | 'expire' = 'confirm'):
      Promise<Payment> =>
      call(this.http, 'POST', `/api/v1/test/payments/${encodeURIComponent(paymentId)}/simulate`, { outcome }),
  };
}

export interface VerifyWebhookOptions {
  /** Reject signatures older than this. Default 300 (five minutes). */
  toleranceSeconds?: number;
  /** Unix seconds; injectable for tests. */
  now?: number;
}

/**
 * Verify a webhook and parse it. Throws TamamoError('WEBHOOK_SIGNATURE_INVALID') on any mismatch.
 *
 * Pass the RAW request body exactly as received - not a re-serialised JSON object, or the signature
 * will not match.
 *
 * ```ts
 * const event = constructWebhookEvent(rawBody, req.headers['tamamo-signature'], process.env.TAMAMO_WEBHOOK_SECRET!);
 * ```
 */
export function constructWebhookEvent(
  rawBody: string | Uint8Array,
  signatureHeader: string | string[] | null | undefined,
  secret: string,
  options: VerifyWebhookOptions = {},
): WebhookEvent {
  const body = typeof rawBody === 'string' ? rawBody : Buffer.from(rawBody).toString('utf8');
  verifyWebhookSignature(body, signatureHeader, secret, options);
  try {
    return JSON.parse(body) as WebhookEvent;
  } catch {
    throw new TamamoError('WEBHOOK_SIGNATURE_INVALID', 'Webhook body is not JSON.');
  }
}

/** `Tamamo-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>` */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | string[] | null | undefined,
  secret: string,
  options: VerifyWebhookOptions = {},
): void {
  if (!secret || !secret.startsWith('whsec_')) {
    throw new TamamoError('CONFIGURATION_ERROR', 'TAMAMO_WEBHOOK_SECRET must be set (it starts with whsec_).');
  }
  const header = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  if (!header) {
    throw new TamamoError('WEBHOOK_SIGNATURE_INVALID', 'Missing Tamamo-Signature header.');
  }
  let timestamp = NaN;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [key, value] = part.trim().split('=', 2);
    if (key === 't') timestamp = Number(value);
    if (key === 'v1' && value) signatures.push(value);
  }
  if (!Number.isFinite(timestamp) || signatures.length === 0) {
    throw new TamamoError('WEBHOOK_SIGNATURE_INVALID', 'Malformed Tamamo-Signature header.');
  }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const tolerance = options.toleranceSeconds ?? 300;
  if (Math.abs(now - timestamp) > tolerance) {
    throw new TamamoError('WEBHOOK_SIGNATURE_INVALID', 'Webhook timestamp is outside the tolerance (possible replay).');
  }
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest();
  const ok = signatures.some((candidate) => {
    if (!/^[0-9a-f]{64}$/i.test(candidate)) return false;
    return timingSafeEqual(expected, Buffer.from(candidate, 'hex'));
  });
  if (!ok) {
    throw new TamamoError('WEBHOOK_SIGNATURE_INVALID', 'Webhook signature does not match. Check TAMAMO_WEBHOOK_SECRET.');
  }
}

/** Sign a payload the way Tamamo does. For your own tests of your webhook handler. */
export function signWebhookPayload(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex')}`;
}

/** Nanograms to a GRAM display string, exactly (no floating point): "2500000000" -> "2.5". */
export { formatGram, toNanograms } from './units.js';
