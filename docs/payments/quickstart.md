# Quickstart: your first GRAM purchase (test mode)

Ten minutes, no real money. You will sell a **Golden Fishing Rod** for **5 GRAM** on TON testnet.

## 1. Set up the project in Tamamo

1. Sign in at [tamamogram.com](https://tamamogram.com) with Telegram and list your game
   at [tamamogram.com/projects/new](https://tamamogram.com/projects/new) if you have not already.
2. Open **Developers → your project**.
3. **Settings → Test receiving wallet:** paste a testnet wallet address you control.
   - Tonkeeper: Settings → tap the logo 5-7 times → Dev mode → Testnet account.
   - Get free test GRAM from [@testgiver_ton_bot](https://t.me/testgiver_ton_bot).
   - The wallet must have sent at least one transaction (so it is active).
4. **API Keys:** create a **test secret key** (`tm_test_sk_…`, shown once - copy it now) and a
   **test publishable key** (`tm_test_pk_…`).
5. **Webhooks:** add your endpoint URL for test mode, e.g. `https://your-game.example/api/tamamo/webhook`
   (for local development use a tunnel such as `cloudflared tunnel --url http://localhost:3000`).
   Copy the signing secret (`whsec_…`, shown once).

## 2. Environment variables (server only)

```bash
TAMAMO_PROJECT_ID=fishing-legends          # your project id, shown in the dashboard
TAMAMO_SECRET_KEY=tm_test_sk_...           # server only. Never in client code.
TAMAMO_WEBHOOK_SECRET=whsec_...            # server only. Never in client code.
TAMAMO_PUBLISHABLE_KEY=tm_test_pk_...      # safe to send to the client
```

## 3. Install

```bash
npm install @tamamo/sdk @tonconnect/ui
```

## 4. Create the product (once)

```ts
import { TamamoServer } from '@tamamo/sdk/server';

const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });
await tamamo.products.create({ externalProductId: 'golden_rod', name: 'Golden Fishing Rod', priceGram: '5' });
```

(Or create it in the dashboard under **Products**.)

## 5. Server: create payments and receive webhooks

```ts
import express from 'express';
import { TamamoServer, constructWebhookEvent } from '@tamamo/sdk/server';

const app = express();
const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });

// The game asks to buy. You know who the player is; Tamamo will tell you again in the webhook.
app.post('/api/shop/buy', express.json(), async (req, res) => {
  const player = await authenticate(req);                       // your existing auth
  const payment = await tamamo.payments.create({ productId: req.body.productId, playerId: player.id });
  res.json({ id: payment.id, clientSecret: payment.clientSecret });
});

// Tamamo tells you it is paid. Raw body: the signature is over the exact bytes.
app.post('/api/tamamo/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = constructWebhookEvent(req.body, req.header('tamamo-signature'), process.env.TAMAMO_WEBHOOK_SECRET!);
  } catch {
    return res.status(400).send('bad signature');
  }
  if (event.event === 'payment.confirmed') {
    await grantOnce(event.id, event.playerId!, event.externalProductId!);   // idempotent - see Webhooks
  }
  res.sendStatus(200);
});
```

## 6. Client: the Buy button

```ts
import { Tamamo } from '@tamamo/sdk';

const tamamo = new Tamamo({
  publishableKey: 'tm_test_pk_...',
  tonConnectManifestUrl: 'https://your-game.example/tonconnect-manifest.json',
});

buyButton.onclick = async () => {
  try {
    await tamamo.purchase({
      createPayment: () => fetch('/api/shop/buy', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'golden_rod' }),
      }).then((r) => r.json()),
      onStage: (stage) => (status.textContent = stage),
    });
    status.textContent = 'Payment confirmed ✓';
    await refreshInventoryFromServer();   // the item was granted by your webhook handler
  } catch (error) {
    status.textContent = error.playerMessage;   // plain words for players
  }
};
```

A TON Connect manifest is a small public JSON file describing your app to wallets - see
[TON Connect manifest](https://docs.ton.org/develop/dapps/ton-connect/manifest).

## 7. Test it

- **With a wallet:** click Buy, approve in your testnet wallet, watch the stages, see the webhook arrive.
- **Without a wallet:** create a payment, then simulate the outcome:

```bash
curl -X POST https://tamamogram.com/api/v1/test/payments/pay_.../simulate \
  -H "Authorization: Bearer $TAMAMO_SECRET_KEY" -H "Content-Type: application/json" \
  -d '{"outcome":"confirm"}'
```

## 8. Go live

Set a **live** receiving wallet, create **live** keys, add a **live** webhook endpoint, and swap the
three environment variables. Nothing else changes.
