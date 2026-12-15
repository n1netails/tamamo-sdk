import { TamamoError } from './errors.js';
import type { TransactionRequest } from './types.js';

/**
 * What the purchase flow needs from a wallet. The built-in adapter wraps TON Connect UI; implement
 * this yourself to use another TON Connect SDK (Unity, a native app bridge, a test double).
 */
export interface WalletAdapter {
  /** Connect if needed. Resolves with the connected account. */
  connect(): Promise<{ address: string; chain: string }>;
  /**
   * Ask the player to approve the transaction. Resolves with the signed message BOC.
   *
   * Call `hooks.onRequestSent` once the request has reached the wallet (for TON Connect: handed to
   * the bridge). From then on the player can approve it in their wallet whatever happens on the
   * page, so the purchase flow waits for the transfer instead of reporting a failure. An adapter
   * that never calls it is treated as before: any error fails the purchase.
   */
  sendTransaction(request: TransactionRequest, hooks?: { onRequestSent?: () => void }): Promise<{ boc: string }>;
  /**
   * Optional: forget the wallet session and abandon any request still waiting on it. The purchase
   * flow calls this when the wallet never answers, so the next attempt reconnects from scratch.
   */
  disconnect?(): Promise<void>;
}

/** The parts of `TonConnectUI` (from `@tonconnect/ui`) this adapter uses. */
export interface TonConnectUILike {
  connected: boolean;
  account: { address: string; chain: string } | null;
  openModal(): Promise<void> | void;
  onStatusChange(callback: (wallet: unknown) => void, errorsHandler?: (error: unknown) => void): () => void;
  onModalStateChange?(callback: (state: { status: string; closeReason?: string | null }) => void): () => void;
  // Loosely typed on purpose: TON Connect types `network` as its own CHAIN enum, and a structural
  // match against that would force every caller to cast. Tamamo's request is exactly its shape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sendTransaction(transaction: any, options?: any): Promise<{ boc: string }>;
  /** Present in every `@tonconnect/ui` release; optional so test doubles can leave it out. */
  disconnect?(): Promise<void>;
}

const CONNECT_TIMEOUT_MS = 5 * 60 * 1000;

/** Wrap an existing `TonConnectUI` instance. Tamamo never sees keys: the wallet signs. */
export function tonConnectWallet(ui: TonConnectUILike): WalletAdapter {
  return {
    async connect() {
      if (ui.connected && ui.account) {
        return { address: ui.account.address, chain: ui.account.chain };
      }
      return new Promise((resolve, reject) => {
        let settled = false;
        const cleanups: Array<() => void> = [];
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          cleanups.forEach((c) => c());
          clearTimeout(timer);
          fn();
        };
        const timer = setTimeout(
          () => finish(() => reject(new TamamoError('WALLET_NOT_CONNECTED', 'Wallet connection timed out.'))),
          CONNECT_TIMEOUT_MS,
        );
        cleanups.push(
          ui.onStatusChange(
            () => {
              if (ui.account) {
                const account = ui.account;
                finish(() => resolve({ address: account.address, chain: account.chain }));
              }
            },
            (error) => finish(() => reject(walletError(error))),
          ),
        );
        if (ui.onModalStateChange) {
          cleanups.push(
            ui.onModalStateChange((state) => {
              if (state.status === 'closed' && !ui.connected) {
                finish(() =>
                  reject(new TamamoError('WALLET_NOT_CONNECTED', 'The player closed the wallet picker.')),
                );
              }
            }),
          );
        }
        Promise.resolve(ui.openModal()).catch((error) => finish(() => reject(walletError(error))));
      });
    },
    async sendTransaction(request, hooks) {
      try {
        // onRequestSent is in @tonconnect/ui 5 and later; older releases ignore it. Closing TON
        // Connect's "confirm in your wallet" sheet (Android back, a tap outside it) rejects this
        // with "Transaction was not sent" even after it fired: the wallet keeps the request.
        return await ui.sendTransaction(request, { onRequestSent: () => hooks?.onRequestSent?.() });
      } catch (error) {
        throw walletError(error);
      }
    },
    async disconnect() {
      // TON Connect UI also clears its "confirm in your wallet" sheet here, which rejects the
      // pending sendTransaction above.
      await ui.disconnect?.();
    },
  };
}

/** Lazily create a `TonConnectUI` from a manifest URL. Requires `@tonconnect/ui` to be installed. */
export async function createTonConnectWallet(manifestUrl: string): Promise<WalletAdapter> {
  let module: { TonConnectUI: new (options: { manifestUrl: string }) => TonConnectUILike };
  try {
    const name = '@tonconnect/ui';
    module = (await import(/* @vite-ignore */ name)) as typeof module;
  } catch {
    throw new TamamoError(
      'CONFIGURATION_ERROR',
      'Install @tonconnect/ui (npm install @tonconnect/ui), or pass tonConnectUI / wallet to new Tamamo().',
    );
  }
  return tonConnectWallet(new module.TonConnectUI({ manifestUrl }));
}

/** Map whatever a wallet threw onto a stable code. */
export function walletError(error: unknown): TamamoError {
  if (error instanceof TamamoError) {
    return error;
  }
  const name = (error as { name?: string })?.name ?? '';
  const message = String((error as { message?: string })?.message ?? error ?? '');
  const text = `${name} ${message}`.toLowerCase();
  if (text.includes('reject') || text.includes('declin') || text.includes('cancel')) {
    return new TamamoError('WALLET_REJECTED', 'The player rejected the transaction in their wallet.');
  }
  if (text.includes('insufficient') || text.includes('not enough') || text.includes('balance')) {
    return new TamamoError('INSUFFICIENT_FUNDS', 'The wallet does not hold enough GRAM.');
  }
  if (text.includes('network') && text.includes('mismatch')) {
    return new TamamoError('NETWORK_MISMATCH', message);
  }
  return new TamamoError('WALLET_ERROR', message || 'The wallet reported an error.');
}
