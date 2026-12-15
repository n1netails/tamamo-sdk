import type { PurchaseStage } from './types.js';

/** What to tell a player at each stage. Plain words, no blockchain jargon. */
export function stageLabel(stage: PurchaseStage | null): string {
  switch (stage) {
    case 'creating_payment':
      return 'Preparing your purchase…';
    case 'connecting_wallet':
      return 'Connect your wallet';
    case 'awaiting_wallet_confirmation':
      return 'Confirm the payment in your wallet';
    case 'processing':
      return 'Processing your payment…';
    case 'confirmed':
      return 'Payment confirmed ✓';
    case 'cancelled':
      return 'Purchase cancelled';
    case 'expired':
      return 'This purchase expired';
    case 'failed':
      return 'Purchase failed';
    default:
      return '';
  }
}
