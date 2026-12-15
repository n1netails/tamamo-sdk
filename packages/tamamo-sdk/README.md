# @tamamo/sdk

Sell items in your game for **GRAM** with [Tamamo Payments](https://tamamogram.com/docs/payments).
The player approves in their own TON wallet; Tamamo verifies the transfer on chain; your server gets
a signed webhook and grants the item.

```bash
npm install @tamamo/sdk @tonconnect/ui
```

## Client (game)

```ts
import { Tamamo } from '@tamamo/sdk';

const tamamo = new Tamamo({
  publishableKey: 'tm_test_pk_...',   // safe in client code
  tonConnectManifestUrl: 'https://your-game.example/tonconnect-manifest.json',
});

const result = await tamamo.purchase({
  createPayment: () => fetch('/api/shop/buy', { method: 'POST', body: JSON.stringify({ productId: 'premium_sword' }),
    headers: { 'Content-Type': 'application/json' } }).then((r) => r.json()),
  onStage: (stage) => console.log(stage),
});
// UI only - the item is granted by your server's webhook handler.
```

## Server

```ts
import { TamamoServer, constructWebhookEvent } from '@tamamo/sdk/server';

const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });
const payment = await tamamo.payments.create({ productId: 'premium_sword', playerId: user.id });

// webhook route (raw body!)
const event = constructWebhookEvent(rawBody, req.headers['tamamo-signature'], process.env.TAMAMO_WEBHOOK_SECRET!);
if (event.event === 'payment.confirmed') await grantOnce(event);
```

Items bought on the project's Tamamogram page can be restored by the paying wallet. Prove the player
controls it first, because addresses are public:

```ts
const { payload } = await tamamo.walletProofs.challenge();   // give payload to TON Connect's tonProof
const { address } = await tamamo.walletProofs.verify({ address: account.address, proof, domains: ['mygame.com'] });
const owned = await tamamo.entitlements.list({ wallet: address });
```

## Entry points

| Import | For |
|---|---|
| `@tamamo/sdk` | `Tamamo` (purchase flow), `TamamoError`, `formatGram`, `stageLabel`, types |
| `@tamamo/sdk/server` | `TamamoServer`, `constructWebhookEvent`, `verifyWebhookSignature`, `signWebhookPayload` (Node ≥ 18) |
| `@tamamo/sdk/react` | `useTamamoPurchase` |
| `@tamamo/sdk/ui` | `mountBuyButton` - a drop-in "Buy with GRAM" button with status dialog |

## Rules

- `TAMAMO_SECRET_KEY` and `TAMAMO_WEBHOOK_SECRET` are server-only. The SDK refuses a secret key in
  `Tamamo` and refuses to construct `TamamoServer` in a browser.
- Grant items only on a verified `payment.confirmed` webhook, idempotently.
- Amounts are nanogram strings (`1 GRAM = 1000000000`).
- GRAM purchases are blocked inside Telegram Mini Apps (`TELEGRAM_STARS_REQUIRED`): Telegram requires
  Stars for digital goods there.

Docs: https://tamamogram.com/docs/payments · For AI agents: https://tamamogram.com/docs/ai-integration.md

## Developing this package

```bash
npm install && npm test && npm run build
```
