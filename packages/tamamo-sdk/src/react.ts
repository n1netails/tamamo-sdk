import { useCallback, useRef, useState } from 'react';
import type { Tamamo, PurchaseOptions, PurchaseResult } from './client.js';
import { TamamoError } from './errors.js';
import type { Payment, PurchaseStage } from './types.js';

export interface TamamoPurchaseState {
  /** null before the first purchase. */
  stage: PurchaseStage | null;
  payment: Payment | null;
  error: TamamoError | null;
  /** True between starting and finishing a purchase. Disable your Buy button while it is. */
  busy: boolean;
  purchase: (options: Omit<PurchaseOptions, 'onStage'>) => Promise<PurchaseResult | null>;
  reset: () => void;
}

/**
 * React state for a purchase.
 *
 * ```tsx
 * const { purchase, stage, error, busy } = useTamamoPurchase(tamamo);
 * <button disabled={busy} onClick={() => purchase({ productId: 'premium_sword' })}>Buy for 5 GRAM</button>
 * ```
 *
 * `stage === 'confirmed'` is for the UI. Grant the item on your server from the webhook.
 */
export function useTamamoPurchase(tamamo: Tamamo): TamamoPurchaseState {
  const [stage, setStage] = useState<PurchaseStage | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<TamamoError | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const purchase = useCallback(
    async (options: Omit<PurchaseOptions, 'onStage'>) => {
      if (running.current) {
        return null;
      }
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        const result = await tamamo.purchase({
          ...options,
          onStage: (next, current) => {
            setStage(next);
            setPayment(current);
          },
        });
        setPayment(result.payment);
        return result;
      } catch (caught) {
        const wrapped = caught instanceof TamamoError ? caught : new TamamoError('WALLET_ERROR', String(caught));
        setError(wrapped);
        setStage((current) => (current === 'cancelled' || current === 'expired' ? current : 'failed'));
        return null;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [tamamo],
  );

  const reset = useCallback(() => {
    setStage(null);
    setPayment(null);
    setError(null);
  }, []);

  return { stage, payment, error, busy, purchase, reset };
}

/** Player-facing text for each stage. */
export { stageLabel } from './ui-text.js';
