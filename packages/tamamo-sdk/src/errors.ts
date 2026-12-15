/**
 * Every error the SDK throws is a TamamoError with a stable `code`. Codes from the API pass through
 * unchanged (see /docs/payments/api-reference#errors); the SDK adds client-side ones below.
 */
export type TamamoErrorCode =
  // API codes
  | 'INVALID_REQUEST'
  | 'AUTHENTICATION_REQUIRED'
  | 'INVALID_API_KEY'
  | 'SECRET_KEY_REQUIRED'
  | 'PUBLISHABLE_KEY_REQUIRED'
  | 'SECRET_KEY_IN_CLIENT'
  | 'FORBIDDEN'
  | 'INVALID_PROJECT'
  | 'PAYMENTS_DISABLED'
  | 'MODE_UNAVAILABLE'
  | 'TEST_MODE_ONLY'
  | 'PROJECT_NOT_CONFIGURED'
  | 'INVALID_PRODUCT'
  | 'PRODUCT_ID_TAKEN'
  | 'INVALID_AMOUNT'
  | 'PAYMENT_NOT_FOUND'
  | 'PAYMENT_EXPIRED'
  | 'PAYMENT_ALREADY_COMPLETED'
  | 'PAYMENT_ALREADY_PROCESSED'
  | 'TRANSACTION_NOT_FOUND'
  | 'TRANSACTION_MISMATCH'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'WEBHOOK_URL_INVALID'
  | 'WEBHOOK_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'CHAIN_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'PRICE_UNAVAILABLE'
  | 'JETTONS_DISABLED'
  | 'CURRENCY_UNAVAILABLE'
  | 'INSUFFICIENT_BALANCE'
  | 'REWARDS_DISABLED'
  | 'REWARD_POOL_NOT_FOUND'
  | 'REWARD_CAP_REACHED'
  | 'REWARD_POOL_EMPTY'
  | 'REWARD_BALANCE_TOO_LOW'
  | 'WITHDRAWAL_NOT_FOUND'
  | 'WITHDRAWAL_TOO_SMALL'
  | 'WITHDRAWAL_ALREADY_PROCESSED'
  | 'REWARD_TOPUPS_DISABLED'
  | 'TOPUP_NOT_FOUND'
  | 'WALLET_PROOF_INVALID'
  | 'SITE_CHECKOUT_UNAVAILABLE'
  | 'NFT_DISABLED'
  | 'NFT_COLLECTION_REQUIRED'
  | 'NFT_NOT_FOUND'
  | 'NFT_NOT_OWNER'
  | 'LISTING_NOT_FOUND'
  | 'LISTING_NOT_ACTIVE'
  // SDK codes
  | 'WALLET_REJECTED'
  | 'WALLET_NOT_CONNECTED'
  | 'WALLET_ERROR'
  | 'WALLET_NO_RESPONSE'
  | 'WALLET_PENDING'
  | 'INSUFFICIENT_FUNDS'
  | 'NETWORK_MISMATCH'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_TIMEOUT'
  | 'TELEGRAM_STARS_REQUIRED'
  | 'WEBHOOK_SIGNATURE_INVALID'
  | 'NETWORK_ERROR'
  | 'CONFIGURATION_ERROR';

export class TamamoError extends Error {
  readonly code: TamamoErrorCode | string;
  readonly status?: number;
  /** A sentence safe to show a player. `message` is for developers. */
  readonly playerMessage: string;

  constructor(code: TamamoErrorCode | string, message: string, status?: number) {
    super(message);
    this.name = 'TamamoError';
    this.code = code;
    this.status = status;
    this.playerMessage = playerMessage(code);
  }
}

/** Plain language for players. No blockchain jargon. */
export function playerMessage(code: string): string {
  switch (code) {
    case 'WALLET_REJECTED':
      return 'You cancelled the payment. Nothing was charged.';
    case 'WALLET_NOT_CONNECTED':
      return 'No wallet was connected. Connect a wallet to buy this item.';
    case 'WALLET_NO_RESPONSE':
      return "Your wallet didn't respond, so we disconnected it. Try again to reconnect. If you did approve it, your item will still arrive.";
    case 'WALLET_PENDING':
      return "Your payment hasn't arrived yet. If you approved it in your wallet, your item will still arrive - please don't pay again.";
    case 'INSUFFICIENT_FUNDS':
      return "Your wallet doesn't have enough GRAM for this purchase.";
    case 'NETWORK_MISMATCH':
      return 'Your wallet is on a different network. Switch networks in your wallet and try again.';
    case 'PAYMENT_EXPIRED':
      return 'This purchase took too long and expired. Please try again.';
    case 'TRANSACTION_MISMATCH':
      return "The payment amount didn't match the price. Contact the game's support.";
    case 'PAYMENT_TIMEOUT':
      return "We're still waiting for your payment to arrive. If it went through, your item will appear shortly.";
    case 'TELEGRAM_STARS_REQUIRED':
      return "Purchases with GRAM aren't available inside Telegram. Open the game in your browser to buy.";
    case 'INVALID_PRODUCT':
      return "This item isn't available right now.";
    case 'RATE_LIMITED':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'PRICE_UNAVAILABLE':
      return "This item's price can't be worked out right now. You have not been charged - please try again shortly.";
    case 'INSUFFICIENT_BALANCE':
      return "Your wallet doesn't hold enough of this token. Nothing was charged.";
    case 'CURRENCY_UNAVAILABLE':
    case 'JETTONS_DISABLED':
      return "This item can't be bought with that currency right now. Try paying with GRAM.";
    case 'NFT_NOT_OWNER':
      return "That wallet doesn't hold this item.";
    case 'LISTING_NOT_ACTIVE':
    case 'LISTING_NOT_FOUND':
      return 'This item is no longer for sale.';
    case 'NFT_DISABLED':
    case 'NFT_COLLECTION_REQUIRED':
    case 'NFT_NOT_FOUND':
      return "This item isn't available right now.";
    case 'REWARD_CAP_REACHED':
      return "You've earned all you can for today. Come back tomorrow!";
    case 'REWARD_POOL_EMPTY':
      return 'The reward pool is empty right now. Check back soon.';
    case 'REWARD_BALANCE_TOO_LOW':
      return "You haven't earned enough for that yet.";
    case 'WITHDRAWAL_TOO_SMALL':
      return "That's below the smallest amount you can withdraw.";
    case 'CHAIN_UNAVAILABLE':
    case 'NETWORK_ERROR':
      return "We couldn't reach the network. Check your connection and try again.";
    default:
      return 'Something went wrong with the purchase. You have not been charged twice - please try again.';
  }
}
