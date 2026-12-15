import type { Tamamo, PurchaseOptions, PurchaseResult } from './client.js';
import { TamamoError } from './errors.js';
import type { PurchaseStage } from './types.js';
import { stageLabel } from './ui-text.js';

export { stageLabel };

export interface BuyButtonOptions extends Omit<PurchaseOptions, 'onStage'> {
  tamamo: Tamamo;
  /** Button text. Default "Buy with GRAM". */
  label?: string;
  /** Called after Tamamo confirms the payment. Refresh your inventory from your server here. */
  onConfirmed?: (result: PurchaseResult) => void;
  onError?: (error: TamamoError) => void;
}

/**
 * A ready-made "Buy with GRAM" button with a small status dialog, for games without a UI framework.
 *
 * ```js
 * mountBuyButton(document.querySelector('#buy-sword'), { tamamo, productId: 'premium_sword', onConfirmed: refreshInventory });
 * ```
 *
 * Returns a function that removes the button.
 */
export function mountBuyButton(target: HTMLElement, options: BuyButtonOptions): () => void {
  const doc = target.ownerDocument;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'tamamo-buy-button';
  button.textContent = options.label ?? 'Buy with GRAM';
  Object.assign(button.style, {
    font: 'inherit', fontWeight: '600', padding: '10px 18px', borderRadius: '10px', border: '0',
    background: '#0098ea', color: '#fff', cursor: 'pointer',
  });
  target.appendChild(button);

  const onClick = async () => {
    const dialog = openDialog(doc);
    button.disabled = true;
    try {
      const result = await options.tamamo.purchase({
        ...options,
        onStage: (stage) => dialog.update(stage),
      });
      dialog.update('confirmed');
      dialog.done('Item delivered!', true);
      options.onConfirmed?.(result);
    } catch (caught) {
      const error = caught instanceof TamamoError ? caught : new TamamoError('WALLET_ERROR', String(caught));
      dialog.done(error.playerMessage, false);
      options.onError?.(error);
    } finally {
      button.disabled = false;
    }
  };
  button.addEventListener('click', onClick);
  return () => {
    button.removeEventListener('click', onClick);
    button.remove();
  };
}

const STEPS: PurchaseStage[] = ['connecting_wallet', 'awaiting_wallet_confirmation', 'processing', 'confirmed'];

function openDialog(doc: Document) {
  const backdrop = doc.createElement('div');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-live', 'polite');
  Object.assign(backdrop.style, {
    position: 'fixed', inset: '0', background: 'rgba(0,0,0,.55)', display: 'grid', placeItems: 'center',
    zIndex: '2147483000', fontFamily: 'system-ui, sans-serif',
  });
  const card = doc.createElement('div');
  Object.assign(card.style, {
    background: '#14141c', color: '#f4f4f8', borderRadius: '16px', padding: '24px', width: 'min(320px, 90vw)',
    boxShadow: '0 20px 60px rgba(0,0,0,.5)', textAlign: 'center',
  });
  const title = doc.createElement('p');
  Object.assign(title.style, { margin: '0 0 16px', fontSize: '17px', fontWeight: '600' });
  const list = doc.createElement('ol');
  Object.assign(list.style, { listStyle: 'none', padding: '0', margin: '0 0 16px', textAlign: 'left', fontSize: '14px' });
  const items = STEPS.map((step) => {
    const li = doc.createElement('li');
    li.textContent = `○ ${stageLabel(step)}`;
    li.style.opacity = '.45';
    li.style.margin = '6px 0';
    list.appendChild(li);
    return li;
  });
  const close = doc.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  Object.assign(close.style, {
    display: 'none', margin: '0 auto', padding: '8px 16px', borderRadius: '8px', border: '0', cursor: 'pointer',
  });
  close.addEventListener('click', () => backdrop.remove());
  card.append(title, list, close);
  backdrop.appendChild(card);
  doc.body.appendChild(backdrop);

  return {
    update(stage: PurchaseStage) {
      title.textContent = stageLabel(stage);
      const index = STEPS.indexOf(stage);
      items.forEach((li, i) => {
        const done = index > i || stage === 'confirmed';
        li.style.opacity = i <= index ? '1' : '.45';
        li.textContent = `${done ? '✓' : i === index ? '●' : '○'} ${stageLabel(STEPS[i])}`;
      });
    },
    done(message: string, ok: boolean) {
      title.textContent = message;
      title.style.color = ok ? '#4ade80' : '#fca5a5';
      close.style.display = 'block';
    },
  };
}
