/**
 * Where the game is running, as far as payments are concerned.
 *
 * Telegram requires digital goods sold inside a Mini App to be paid in Telegram Stars, so the SDK
 * refuses to start a GRAM purchase inside one. See /docs/payments/security#telegram.
 */
export type PaymentEnvironment = 'telegram_mini_app' | 'browser' | 'server';

interface TelegramWindow {
  Telegram?: { WebApp?: { initData?: string } };
}

export function detectEnvironment(scope: unknown = globalThis): PaymentEnvironment {
  const w = scope as TelegramWindow & { document?: unknown };
  if (!w || typeof w.document === 'undefined') {
    return 'server';
  }
  const initData = w.Telegram?.WebApp?.initData;
  if (typeof initData === 'string' && initData.length > 0) {
    return 'telegram_mini_app';
  }
  return 'browser';
}
