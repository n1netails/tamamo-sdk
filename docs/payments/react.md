# React

```bash
npm install @tamamo/sdk @tonconnect/ui-react
```

Create one `Tamamo` instance and use the hook. If your app already uses `@tonconnect/ui-react`,
pass its `TonConnectUI` instance so there is one wallet connection.

```tsx
import { useMemo } from 'react';
import { TonConnectUIProvider, useTonConnectUI } from '@tonconnect/ui-react';
import { Tamamo } from '@tamamo/sdk';
import { useTamamoPurchase, stageLabel } from '@tamamo/sdk/react';

export function App() {
  return (
    <TonConnectUIProvider manifestUrl="https://your-game.example/tonconnect-manifest.json">
      <Shop />
    </TonConnectUIProvider>
  );
}

function Shop() {
  const [tonConnectUI] = useTonConnectUI();
  const tamamo = useMemo(
    () => new Tamamo({ publishableKey: import.meta.env.VITE_TAMAMO_PUBLISHABLE_KEY, tonConnectUI }),
    [tonConnectUI],
  );
  const { purchase, stage, error, busy, reset } = useTamamoPurchase(tamamo);

  const buy = (productId: string) =>
    purchase({
      createPayment: () =>
        fetch('/api/shop/buy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId }),
        }).then((r) => r.json()),
    }).then((result) => {
      if (result) refetchInventory();   // granted by your webhook handler on the server
    });

  return (
    <div className="item-card">
      <h3>Golden Fishing Rod</h3>
      <p>5 GRAM</p>
      <button disabled={busy} onClick={() => buy('golden_rod')}>
        {busy ? stageLabel(stage) : 'Buy with GRAM'}
      </button>
      {stage === 'confirmed' && <p>Payment confirmed ✓ Item delivered!</p>}
      {error && (
        <p role="alert">
          {error.playerMessage} <button onClick={reset}>OK</button>
        </p>
      )}
    </div>
  );
}
```

Only the publishable key is in the React app (`VITE_TAMAMO_PUBLISHABLE_KEY`). Never prefix a secret
with `VITE_`, `NEXT_PUBLIC_` or `REACT_APP_` - those are compiled into the client bundle.

Next.js: put `/api/shop/buy` and `/api/tamamo/webhook` in route handlers - see
[Backend → Next.js](/docs/payments/backend#nextjs-app-router).
