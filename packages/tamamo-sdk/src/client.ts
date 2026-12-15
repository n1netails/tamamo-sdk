import { detectEnvironment } from './environment.js';
import { TamamoError, playerMessage } from './errors.js';
import { DEFAULT_API_BASE_URL, call, resolveFetch, type FetchLike, type HttpOptions } from './http.js';
import type { List, Payment, PaymentMode, Product, PurchaseStage, TransactionRequest } from './types.js';

/** What `getConfig()` returns. */
export interface ClientConfig {
  projectId: string;
  projectName: string;
  mode: PaymentMode;
  livemode: boolean;
  network: 'mainnet' | 'testnet';
  chainId: string;
  currency: 'GRAM';
  /** The token this mode accepts beside GRAM, or null. */
  jetton: { master: string; symbol: string; decimals: number } | null;
}
import { createTonConnectWallet, tonConnectWallet, type TonConnectUILike, type WalletAdapter } from './wallet.js';

export interface TamamoOptions {
  /**
   * Your publishable key, `tm_test_pk_...` or `tm_live_pk_...`. Safe to ship in a game client.
   * NEVER put a secret key (`_sk_`) here.
   */
  publishableKey: string;
  /** Optional: your Tamamo project id. When given, the SDK checks the key belongs to it. */
  projectId?: string;
  /** An existing `TonConnectUI` instance. */
  tonConnectUI?: TonConnectUILike;
  /** Or a manifest URL, and the SDK creates `TonConnectUI` itself (needs `@tonconnect/ui`). */
  tonConnectManifestUrl?: string;
  /** Or any wallet adapter. */
  wallet?: WalletAdapter;
  /** Defaults to https://tamamogram.com. */
  apiBaseUrl?: string;
  fetch?: FetchLike;
  /** How often to poll for confirmation, in ms. Default 2500. */
  pollIntervalMs?: number;
  /**
   * Run inside a Telegram Mini App anyway. Leave false: Telegram requires digital goods sold inside
   * Mini Apps to be paid with Telegram Stars. See /docs/payments/security#telegram.
   */
  allowInsideTelegramMiniApp?: boolean;
}

export interface PurchaseOptions {
  /** A `prod_...` id or your own externalProductId, e.g. "premium_sword". */
  productId?: string;
  /**
   * A payment your server already created (recommended): pass its `id` and `clientSecret`.
   * Your server then knows exactly which player is paying.
   */
  payment?: { id: string; clientSecret: string };
  /** Or a function that asks your server to create one. */
  createPayment?: () => Promise<{ id: string; clientSecret: string }>;
  /** Only used when the client creates the payment. It is a claim, not verified by Tamamo. */
  playerId?: string;
  /**
   * Only used when the client creates the payment: "GRAM" (the default), or "JETTON" / the token's
   * symbol to pay the product's price in the project's token. A payment your server created already
   * carries its currency, and purchase() pays it in that.
   */
  currency?: string;
  metadata?: Record<string, unknown>;
  /** Called on every stage change, to drive your UI. */
  onStage?: (stage: PurchaseStage, payment: Payment | null) => void;
  /**
   * Give up on a wallet that has not answered the approval request after this many ms of the
   * player looking at the game, and disconnect it (`WALLET_NO_RESPONSE`). Time spent in the wallet
   * app does not count. The payment stays open, so an approval that does land still confirms.
   * Default 3 minutes; 0 waits forever.
   */
  walletResponseTimeoutMs?: number;
  /**
   * How long to keep watching for the transfer after the wallet request was sent but the wallet
   * flow ended without an answer (TON Connect's sheet closed, the connection dropped). The player
   * may already have approved it, or still can: asking the wallet again instead is how a player
   * pays twice. Also how long a later purchase() of the same payment waits for that request before
   * sending another. Then it throws `WALLET_PENDING`. Default 2 minutes.
   */
  lateApprovalTimeoutMs?: number;
  /** Give up waiting for confirmation after this many ms (the payment may still confirm later). Default 5 minutes. */
  confirmationTimeoutMs?: number;
  signal?: AbortSignal;
}

export interface PurchaseResult {
  paymentId: string;
  /**
   * 'confirmed' means Tamamo verified the transfer on chain. Use it to update your UI.
   * GRANT THE ITEM ON YOUR SERVER, from the payment.confirmed webhook - never because this resolved.
   */
  status: 'confirmed';
  externalProductId: string;
  payment: Payment;
}

/**
 * Tamamo Payments for game clients.
 *
 * ```ts
 * const tamamo = new Tamamo({ publishableKey: 'tm_test_pk_...', tonConnectManifestUrl: '/tonconnect-manifest.json' });
 * const result = await tamamo.purchase({ productId: 'premium_sword' });
 * ```
 *
 * The client flow is for the player's experience. Your server, via webhooks, is the source of truth.
 */
export class Tamamo {
  private readonly http: HttpOptions;
  private readonly options: TamamoOptions;
  private walletPromise: Promise<WalletAdapter> | null = null;

  constructor(options: TamamoOptions) {
    if (!options || typeof options.publishableKey !== 'string') {
      throw new TamamoError('CONFIGURATION_ERROR', 'new Tamamo({ publishableKey }) is required.');
    }
    if (/^tm_(test|live)_sk_/.test(options.publishableKey)) {
      throw new TamamoError(
        'SECRET_KEY_IN_CLIENT',
        'A secret key was passed to the client SDK. Secret keys must never be in client code: revoke it in the ' +
          'Tamamo dashboard, create a new one for your server, and use the publishable key (tm_..._pk_) here.',
      );
    }
    if (!/^tm_(test|live)_pk_/.test(options.publishableKey)) {
      throw new TamamoError('CONFIGURATION_ERROR', 'publishableKey must look like tm_test_pk_... or tm_live_pk_...');
    }
    this.options = options;
    this.http = {
      apiBaseUrl: options.apiBaseUrl ?? DEFAULT_API_BASE_URL,
      key: options.publishableKey,
      fetch: resolveFetch(options.fetch),
    };
  }

  /** "test" or "live", read from the key. */
  get mode(): PaymentMode {
    return this.options.publishableKey.startsWith('tm_live_') ? 'live' : 'test';
  }

  /** Active products, with prices, for your shop UI. */
  async getProducts(): Promise<Product[]> {
    const list = await call<List<Product>>(this.http, 'GET', '/api/v1/client/products');
    return list.data;
  }

  /** The key's project and mode, and the token it accepts beside GRAM (`jetton`, or null). */
  async getConfig(): Promise<ClientConfig> {
    return call<ClientConfig>(this.http, 'GET', '/api/v1/client/config');
  }

  /**
   * A token payment's (or an NFT-minting payment's) request to sign, for the wallet that will pay. `purchase()` calls this
   * itself once the wallet is connected; you need it only with a wallet flow of your own.
   */
  async getTransaction(handle: { id: string; clientSecret: string }, wallet: string): Promise<TransactionRequest> {
    return call<TransactionRequest>(this.http, 'POST',
      `/api/v1/client/payments/${encodeURIComponent(handle.id)}/transaction`, { wallet },
      { 'X-Tamamo-Client-Secret': handle.clientSecret });
  }

  async getPayment(id: string, clientSecret: string): Promise<Payment> {
    return call<Payment>(this.http, 'GET', `/api/v1/client/payments/${encodeURIComponent(id)}`, undefined, {
      'X-Tamamo-Client-Secret': clientSecret,
    });
  }

  /**
   * The whole purchase: create (or receive) the payment, connect the wallet, ask the player to
   * approve, then wait for Tamamo to verify the transfer on chain.
   *
   * Resolves only when the payment is confirmed. Rejects with a TamamoError otherwise - show
   * `error.playerMessage` to the player.
   */
  async purchase(options: PurchaseOptions): Promise<PurchaseResult> {
    const stage = (s: PurchaseStage, p: Payment | null) => options.onStage?.(s, p);

    if (!this.options.allowInsideTelegramMiniApp && detectEnvironment() === 'telegram_mini_app') {
      throw new TamamoError(
        'TELEGRAM_STARS_REQUIRED',
        'GRAM purchases are disabled inside Telegram Mini Apps: Telegram requires Telegram Stars for digital goods ' +
          'sold there. Offer GRAM purchases on the web version of your game.',
      );
    }

    stage('creating_payment', null);
    const handle = await this.obtainPayment(options);
    let payment = await this.getPayment(handle.id, handle.clientSecret);
    if (this.options.projectId && payment.projectId !== this.options.projectId) {
      throw new TamamoError('CONFIGURATION_ERROR',
        `This publishable key belongs to project "${payment.projectId}", not "${this.options.projectId}".`);
    }
    if (payment.status === 'confirmed') {
      stage('confirmed', payment);
      return result(payment);
    }
    if (!payment.transactionRequest && (payment.status === 'submitted' || payment.status === 'confirming')) {
      // Already signed - the player approved it on an earlier try (the page may have reloaded on
      // the way back from the wallet app). Asking the wallet again could only charge them twice.
      stage('processing', payment);
      payment = await this.waitForConfirmation(handle, options, stage);
      stage('confirmed', payment);
      return result(payment);
    }
    // A token payment, and one that mints an NFT, has no request until the paying wallet is known
    // (a token transfer starts from the payer's own jetton wallet; a mint is signed for its buyer).
    // It is fetched below.
    const walletBound = (payment.currency === 'JETTON' || !!payment.nft) && payment.status === 'awaiting_wallet';
    if (!payment.transactionRequest && !walletBound) {
      throw terminalError(payment);
    }

    const lateApproval = options.lateApprovalTimeoutMs ?? DEFAULT_LATE_APPROVAL_MS;
    const earlier = requestedAt(handle.id);
    if (earlier !== null && Date.now() - earlier < lateApproval) {
      // An earlier try already put this payment's request in a wallet (the page may have reloaded
      // on the way back from the wallet app). Sending another would leave two requests for one
      // payment there, and approving both charges twice. Give that one its time first.
      stage('awaiting_wallet_confirmation', payment);
      const landed = await this.lateApproval(handle, options, stage, earlier + lateApproval - Date.now());
      if (landed) {
        stage('confirmed', landed);
        return result(landed);
      }
    }

    const wallet = await this.wallet();
    stage('connecting_wallet', payment);
    const account = await wallet.connect();
    const chain = payment.transactionRequest?.network ?? (payment.network === 'mainnet' ? '-239' : '-3');
    if (account.chain && account.chain !== chain) {
      throw new TamamoError('NETWORK_MISMATCH',
        `The wallet is on chain ${account.chain} but this ${payment.mode} payment is on ` +
          `${payment.network} (${chain}). ` +
          (payment.mode === 'test' ? 'Switch the wallet to testnet.' : 'Switch the wallet to mainnet.'));
    }
    let request = payment.transactionRequest;
    if (!request) {
      try {
        request = await this.getTransaction(handle, account.address);
      } catch (error) {
        if (error instanceof TamamoError && error.code === 'INSUFFICIENT_BALANCE') {
          // Nothing reached the wallet, so nothing can arrive: close the payment for a clean retry.
          await this.cancel(handle).catch(() => undefined);
          stage('cancelled', payment);
        }
        throw error;
      }
    }

    stage('awaiting_wallet_confirmation', payment);
    let signed: { boc: string } | null = null;
    let failure: TamamoError | null = null;
    let requestSent = false;
    const silence = walletSilence(options.walletResponseTimeoutMs ?? DEFAULT_WALLET_RESPONSE_TIMEOUT_MS);
    try {
      const sent = wallet.sendTransaction(request, {
        onRequestSent: () => {
          requestSent = true;
          rememberRequest(handle.id);
        },
      });
      sent.catch(() => undefined); // it rejects after a timeout too, once the wallet is disconnected
      signed = await Promise.race([sent, silence.expired]);
    } catch (error) {
      failure = error instanceof TamamoError ? error : new TamamoError('WALLET_ERROR', String(error));
    } finally {
      silence.stop();
    }

    if (failure) {
      if (failure.code === 'WALLET_NO_RESPONSE') {
        // A wallet that never answers usually means a session only this page still remembers: the
        // request went to the bridge and no wallet is listening. Drop it so the next attempt
        // reconnects. Do NOT cancel the payment: if the wallet did get the request, the player may
        // still approve it, and that transfer must confirm rather than pay for a cancelled order.
        await wallet.disconnect?.().catch(() => undefined);
        stage('failed', payment);
        throw failure;
      }
      if (failure.code === 'WALLET_REJECTED' || failure.code === 'INSUFFICIENT_FUNDS') {
        await this.cancel(handle).catch(() => undefined);
        stage('cancelled', payment);
        throw failure;
      }
      if (!requestSent) {
        stage('failed', payment);
        throw failure;
      }
      // The wallet has the request, and nothing on this page can take it back: TON Connect throws
      // "Transaction was not sent" when its sheet closes (Android back, a tap outside it), often
      // just as the player approves. Saying "nothing was charged" here is how a player came to pay
      // twice. Watch the chain for that transfer instead; the player can still approve it.
      const landed = await this.lateApproval(handle, options, stage, lateApproval);
      if (landed) {
        stage('confirmed', landed);
        return result(landed);
      }
      stage('failed', payment);
      throw new TamamoError('WALLET_PENDING',
        `Payment ${handle.id}: the wallet flow ended (${failure.message}) and no transfer arrived within ` +
          `${lateApproval} ms. The request may still be in the wallet; if it is approved, the payment confirms.`);
    }

    forgetRequest(handle.id);
    stage('processing', payment);
    payment = await call<Payment>(this.http, 'POST',
      `/api/v1/client/payments/${encodeURIComponent(handle.id)}/submitted`, { boc: signed!.boc },
      { 'X-Tamamo-Client-Secret': handle.clientSecret }).catch(() => payment);

    payment = await this.waitForConfirmation(handle, options, stage);
    stage('confirmed', payment);
    return result(payment);
  }

  /** Poll until the payment is confirmed, failed or expired. */
  async waitForConfirmation(
    handle: { id: string; clientSecret: string },
    options: Pick<PurchaseOptions, 'confirmationTimeoutMs' | 'signal'> = {},
    stage: (s: PurchaseStage, p: Payment | null) => void = () => undefined,
  ): Promise<Payment> {
    const interval = this.options.pollIntervalMs ?? 2500;
    const deadline = Date.now() + (options.confirmationTimeoutMs ?? 5 * 60 * 1000);
    for (;;) {
      if (options.signal?.aborted) {
        throw new TamamoError('PAYMENT_TIMEOUT', 'Stopped waiting for confirmation.');
      }
      let payment: Payment | null = null;
      try {
        payment = await this.getPayment(handle.id, handle.clientSecret);
      } catch (error) {
        if (!(error instanceof TamamoError) || (error.code !== 'NETWORK_ERROR' && error.code !== 'CHAIN_UNAVAILABLE')) {
          throw error;
        }
      }
      if (payment) {
        if (payment.status === 'confirmed') {
          return payment;
        }
        if (payment.status === 'failed' || payment.status === 'expired') {
          stage(payment.status, payment);
          throw terminalError(payment);
        }
      }
      if (Date.now() >= deadline) {
        throw new TamamoError('PAYMENT_TIMEOUT',
          `Payment ${handle.id} is not confirmed yet. It may still confirm; your server will get the webhook.`);
      }
      await sleep(interval);
    }
  }

  /**
   * Wait up to `ms` for a transfer the wallet may still send. The confirmed payment, or null when
   * none arrived in time. Throws if the payment ended (expired, failed) or the caller aborted.
   */
  private async lateApproval(
    handle: { id: string; clientSecret: string },
    options: PurchaseOptions,
    stage: (s: PurchaseStage, p: Payment | null) => void,
    ms: number,
  ): Promise<Payment | null> {
    try {
      const payment = await this.waitForConfirmation(handle, { confirmationTimeoutMs: ms, signal: options.signal }, stage);
      forgetRequest(handle.id);
      return payment;
    } catch (error) {
      if (error instanceof TamamoError && error.code === 'PAYMENT_TIMEOUT' && !options.signal?.aborted) {
        return null;
      }
      throw error;
    }
  }

  private async obtainPayment(options: PurchaseOptions): Promise<{ id: string; clientSecret: string }> {
    if (options.payment) {
      return options.payment;
    }
    if (options.createPayment) {
      return options.createPayment();
    }
    if (!options.productId) {
      throw new TamamoError('INVALID_PRODUCT', 'purchase() needs productId, payment or createPayment.');
    }
    const created = await call<Payment>(this.http, 'POST', '/api/v1/client/payments', {
      productId: options.productId,
      playerId: options.playerId,
      metadata: options.metadata,
      ...(options.currency ? { currency: options.currency } : {}),
    });
    if (!created.clientSecret) {
      throw new TamamoError('INTERNAL_ERROR', 'Tamamo did not return a client secret.');
    }
    return { id: created.id, clientSecret: created.clientSecret };
  }

  private async cancel(handle: { id: string; clientSecret: string }): Promise<void> {
    await call(this.http, 'POST', `/api/v1/client/payments/${encodeURIComponent(handle.id)}/cancel`, undefined, {
      'X-Tamamo-Client-Secret': handle.clientSecret,
    });
  }

  private wallet(): Promise<WalletAdapter> {
    if (!this.walletPromise) {
      if (this.options.wallet) {
        this.walletPromise = Promise.resolve(this.options.wallet);
      } else if (this.options.tonConnectUI) {
        this.walletPromise = Promise.resolve(tonConnectWallet(this.options.tonConnectUI));
      } else if (this.options.tonConnectManifestUrl) {
        this.walletPromise = createTonConnectWallet(this.options.tonConnectManifestUrl);
      } else {
        this.walletPromise = Promise.reject(new TamamoError('CONFIGURATION_ERROR',
          'Pass tonConnectUI, tonConnectManifestUrl or wallet to new Tamamo() so players can pay.'));
      }
    }
    return this.walletPromise;
  }
}

function result(payment: Payment): PurchaseResult {
  return { paymentId: payment.id, status: 'confirmed', externalProductId: payment.externalProductId, payment };
}

function terminalError(payment: Payment): TamamoError {
  if (payment.status === 'expired') {
    return new TamamoError('PAYMENT_EXPIRED', 'This payment has expired. Create a new payment.');
  }
  if (payment.status === 'confirmed' || payment.status === 'confirming') {
    return new TamamoError('PAYMENT_ALREADY_COMPLETED', 'This payment is already paid.');
  }
  const code = payment.failure?.code ?? 'PAYMENT_FAILED';
  return new TamamoError(code, payment.failure?.message ?? `Payment is ${payment.status}.`);
}

const DEFAULT_WALLET_RESPONSE_TIMEOUT_MS = 3 * 60 * 1000;
/** Transfers approved as TON Connect's sheet closed landed 20-30 s later in production. */
const DEFAULT_LATE_APPROVAL_MS = 2 * 60 * 1000;

/**
 * When each payment's request was handed to a wallet, kept in localStorage so it survives the page
 * reloading on the way back from the wallet app. Best effort: without storage, a reloaded page
 * cannot know, as before.
 */
const REQUESTS_KEY = 'tamamo.walletRequests';
const REQUEST_MEMORY_MS = 60 * 60 * 1000;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // access denied (sandboxed iframe, storage disabled)
  }
}

function readRequests(): Record<string, number> {
  try {
    const parsed = JSON.parse(storage()?.getItem(REQUESTS_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeRequests(update: (all: Record<string, number>) => void): void {
  try {
    const all = readRequests();
    update(all);
    const now = Date.now();
    for (const [id, at] of Object.entries(all)) {
      if (typeof at !== 'number' || now - at > REQUEST_MEMORY_MS) delete all[id];
    }
    storage()?.setItem(REQUESTS_KEY, JSON.stringify(all));
  } catch {
    // full or unavailable: nothing to do
  }
}

function rememberRequest(paymentId: string): void {
  writeRequests((all) => {
    all[paymentId] = Date.now();
  });
}

function forgetRequest(paymentId: string): void {
  writeRequests((all) => {
    delete all[paymentId];
  });
}

function requestedAt(paymentId: string): number | null {
  const at = readRequests()[paymentId];
  return typeof at === 'number' ? at : null;
}
/** A tick longer than this means the page was frozen in the background, not that time was spent waiting. */
const FROZEN_GAP_MS = 5000;
/** After the player comes back from their wallet app, a reply already on its way gets this long to land. */
const RETURN_GRACE_MS = 15000;

/**
 * Rejects with WALLET_NO_RESPONSE once the wallet has had `ms` of the player's attention without
 * answering. Time with the page hidden (the player is in their wallet app) or frozen does not
 * count. `ms` of 0 never rejects.
 */
function walletSilence(ms: number): { expired: Promise<never>; stop: () => void } {
  let timer: ReturnType<typeof setInterval> | undefined;
  const expired = new Promise<never>((_, reject) => {
    if (!(ms > 0)) {
      return;
    }
    let waited = 0;
    let last = Date.now();
    timer = setInterval(() => {
      const now = Date.now();
      const away = (typeof document !== 'undefined' && document.visibilityState === 'hidden') || now - last > FROZEN_GAP_MS;
      if (away) {
        waited = Math.min(waited, ms - RETURN_GRACE_MS);
      } else {
        waited += now - last;
      }
      last = now;
      if (waited >= ms) {
        clearInterval(timer);
        reject(new TamamoError('WALLET_NO_RESPONSE', `The wallet did not answer the transaction request within ${ms} ms.`));
      }
    }, 1000);
  });
  expired.catch(() => undefined);
  return { expired, stop: () => clearInterval(timer) };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { playerMessage };
