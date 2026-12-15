# Backend guide

Your backend has three jobs:

1. **Create payments** for authenticated players (so you know who is paying).
2. **Receive webhooks** and grant items exactly once.
3. Optionally **restore purchases** from Tamamo's entitlement records.

It holds the two secrets: `TAMAMO_SECRET_KEY` and `TAMAMO_WEBHOOK_SECRET`.

## Environment

```bash
TAMAMO_SECRET_KEY=tm_test_sk_...
TAMAMO_WEBHOOK_SECRET=whsec_...
TAMAMO_API_URL=https://tamamogram.com     # optional
```

## Node.js / TypeScript (Express)

```ts
import express from 'express';
import { TamamoServer, constructWebhookEvent, TamamoError } from '@tamamo/sdk/server';

const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });
const app = express();

// 1. Create a payment for the signed-in player.
app.post('/api/shop/buy', express.json(), requirePlayer, async (req, res) => {
  try {
    const payment = await tamamo.payments.create(
      { productId: String(req.body.productId), playerId: req.player.id },
      { idempotencyKey: req.header('x-request-id') ?? undefined },
    );
    res.json({ id: payment.id, clientSecret: payment.clientSecret, amountGram: payment.amountGram });
  } catch (error) {
    const code = error instanceof TamamoError ? error.code : 'INTERNAL_ERROR';
    res.status(400).json({ error: code });
  }
});

// 2. Webhook. Must use the raw body.
app.post('/api/tamamo/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = constructWebhookEvent(req.body, req.header('tamamo-signature'), process.env.TAMAMO_WEBHOOK_SECRET!);
  } catch {
    return res.status(400).send('invalid signature');
  }
  if (event.event === 'payment.confirmed' && event.playerId) {
    await grantItemOnce({ eventId: event.id, paymentId: event.paymentId!, playerId: event.playerId,
      itemId: event.externalProductId! });
  }
  res.sendStatus(200);
});

// 3. Restore purchases (e.g. new device).
app.get('/api/shop/owned', requirePlayer, async (req, res) => {
  const owned = await tamamo.entitlements.list({ playerId: req.player.id });
  res.json(owned.map((e) => e.externalProductId));
});
```

`grantItemOnce` must be idempotent - see [Webhooks → Idempotency](/docs/payments/webhooks#idempotency-required).

### Next.js (App Router)

```ts
// app/api/tamamo/webhook/route.ts
import { constructWebhookEvent } from '@tamamo/sdk/server';

export async function POST(request: Request) {
  const raw = await request.text();
  let event;
  try {
    event = constructWebhookEvent(raw, request.headers.get('tamamo-signature'), process.env.TAMAMO_WEBHOOK_SECRET!);
  } catch {
    return new Response('invalid signature', { status: 400 });
  }
  if (event.event === 'payment.confirmed') {
    await grantItemOnce(event);
  }
  return new Response(null, { status: 200 });
}
```

## Any other language

The API is plain HTTPS + JSON. Creating a payment:

```bash
curl -X POST https://tamamogram.com/api/v1/payments \
  -H "Authorization: Bearer $TAMAMO_SECRET_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1234" \
  -d '{"productId":"golden_rod","playerId":"player_456"}'
```

Webhook verification in Python and plain Node is in [Webhooks](/docs/payments/webhooks#verify-the-signature).

## Who is the player?

- **Server-created payments** (`createdVia: "server"`): `playerId` is whatever your server said - you
  authenticated the player, so it is trustworthy. **Recommended.**
- **Client-created payments** (`createdVia: "client"`): `playerId` came from the game client and is
  unverified. Someone could claim another player's id - at worst, they pay to gift that player an
  item. Fine for anonymous or gift-style purchases; otherwise create payments on your server.

## Checklist

- [ ] Secrets only in server environment variables.
- [ ] Payments created on the server for signed-in players.
- [ ] Webhook route uses the raw body and verifies the signature.
- [ ] Granting is idempotent (unique `event.id` and unique `paymentId`).
- [ ] Grant only on `payment.confirmed`.
- [ ] Respond 2xx within 10 seconds.
- [ ] Tested with test keys and simulated outcomes before going live.
