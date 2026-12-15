/**
 * The one rule this package exists to keep: it never runs with a live key. A coding agent can be
 * talked into things by text it reads (a product description, a page, a log line), and with a live
 * secret key that would mean real prices and real money. Test keys pay on TON testnet, with coins
 * that are free, so the worst an agent can do here is make a mess in test mode.
 *
 * Checked twice: by the key's prefix before the server starts, and by the mode the API reports for
 * the key before the first call that uses it (see `TestModeGuard`).
 */
export type KeyCheck =
  | { kind: 'none' }
  | { kind: 'test'; key: string };

export class KeyRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KeyRefused';
  }
}

export function checkSecretKey(raw: string | undefined): KeyCheck {
  const key = raw?.trim();
  if (!key) {
    return { kind: 'none' };
  }
  if (/^tm_live_/.test(key)) {
    throw new KeyRefused(
      'TAMAMO_SECRET_KEY is a live key. @tamamo/mcp only runs with test keys (tm_test_sk_...), so an ' +
        'agent can never change live prices or touch real payments. Create a test key in the dashboard ' +
        '(Developers -> your project -> API Keys) and use that instead.');
  }
  if (/^tm_test_pk_/.test(key)) {
    throw new KeyRefused(
      'TAMAMO_SECRET_KEY is a publishable key (tm_test_pk_...). Use the test secret key (tm_test_sk_...).');
  }
  if (!/^tm_test_sk_[A-Za-z0-9_-]+$/.test(key)) {
    throw new KeyRefused('TAMAMO_SECRET_KEY does not look like a Tamamo test secret key (tm_test_sk_...).');
  }
  return { kind: 'test', key };
}
