# Webhooks

Webhooks are how your server learns a payment is **confirmed** - and the only signal you should
grant items on.

## Events

| `event` | When | What to do |
|---|---|---|
| `payment.confirmed` | Tamamo verified the transfer on chain | **Grant the item** (idempotently) |
| `payment.failed` | A transfer arrived but was wrong (e.g. underpaid: `failure.code = TRANSACTION_MISMATCH`) | Do not grant. Optionally tell the player to contact support. |
| `payment.expired` | Nothing arrived in time | Do not grant. Nothing to do. |
| `webhook.test` | You pressed **Send test** in the dashboard | Respond 2xx |

## Request

```http
POST /api/tamamo/webhook HTTP/1.1
Content-Type: application/json
User-Agent: Tamamo-Webhooks/1
Tamamo-Event-Id: evt_01JB9...
Tamamo-Event: payment.confirmed
Tamamo-Delivery-Attempt: 1
Tamamo-Signature: t=1791370800,v1=5f2c...e9

{
  "id": "evt_01JB9...",
  "event": "payment.confirmed",
  "createdAt": "2026-10-07T12:01:05Z",
  "livemode": false,
  "mode": "test",
  "projectId": "fishing-legends",
  "paymentId": "pay_01JB8Z...",
  "status": "confirmed",
  "productId": "prod_01JB8Y...",
  "externalProductId": "golden_rod",
  "productName": "Golden Fishing Rod",
  "amount": "5000000000",
  "currency": "GRAM",
  "playerId": "player_456",
  "createdVia": "server",
  "metadata": { "server": "eu-1" },
  "entitlementId": "ent_01JB9...",
  "transaction": {
    "hash": "...",
    "lt": "47000000000001",
    "payer": "0QD...",
    "receivedAmount": "5000000000",
    "network": "testnet"
  },
  "failure": null,
  "simulated": false
}
```

When the deployment charges a platform fee, the body also has
`"fee": { "amount": "250000000", "developerAmount": "4750000000" }` after `currency`: `amount` is
still the full price, and `developerAmount` is what reached your wallet (`transaction.receivedAmount`
is that transfer). Without a fee the field is absent, not `null`.

When the product is priced in a national currency, the body also has
`"fiat": { "currency": "USD", "amount": "4.99", "rate": "2.5" }` right after `currency`: the price the
payment was converted from and the rate (units of that currency per GRAM). `amount` is still the GRAM
amount that was paid; grant the item on it, as for any payment. Absent, not `null`, otherwise.

When the player paid in the project's token, `currency` is `"JETTON"`, `amount` (and the `fee`
amounts) are the token's base units, and the body has
`"jetton": { "master": "EQ…", "symbol": "TONFISH", "decimals": 9, "amount": "150" }` right after
`currency`. Grant the item exactly as for a GRAM payment: what was bought is `externalProductId`,
whichever currency paid for it. Absent, not `null`, for GRAM.

## Verify the signature

`Tamamo-Signature` is `t=<unix seconds>,v1=<hex>` where

```
v1 = hex( HMAC_SHA256( key = TAMAMO_WEBHOOK_SECRET, message = t + "." + rawBody ) )
```

Rules:

1. Use the **raw request body bytes**, not re-serialised JSON. In Express use
   `express.raw({ type: 'application/json' })` on the webhook route.
2. Compare in constant time.
3. Reject if `|now - t| > 300` seconds (replay protection).
4. Reject with `400` if anything fails. Never process an unverified body.

With the SDK:

```ts
import { constructWebhookEvent } from '@tamamo/sdk/server';
const event = constructWebhookEvent(rawBody, req.headers['tamamo-signature'], process.env.TAMAMO_WEBHOOK_SECRET!);
```

Without it (Node):

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function verify(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
  const given = Buffer.from(parts.v1 ?? '', 'hex');
  return given.length === expected.length && timingSafeEqual(expected, given);
}
```

Python:

```python
import hmac, hashlib, time

def verify(raw_body: bytes, header: str, secret: str) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(","))
    t = int(parts["t"])
    if abs(time.time() - t) > 300:
        return False
    expected = hmac.new(secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))
```

**Test vector:** secret `whsec_test`, `t=1700000000`, body `{"id":"evt_1"}` →
`v1=c89214b5b5da833daed6f0b8c5bb6bd58cea9022bd80ccc78230f3942d632925`.

## Idempotency (required)

Delivery is **at least once**. The same event can arrive more than once (a retry after your server
answered too slowly, a manual redelivery from the dashboard). The event `id` and the `paymentId`
never change between deliveries.

Grant in one database transaction, keyed on something unique:

```sql
-- your database
create table tamamo_processed_events (event_id text primary key, processed_at timestamptz not null default now());
create table player_items (player_id text, item_id text, payment_id text unique, granted_at timestamptz default now());
```

```ts
await db.transaction(async (tx) => {
  const inserted = await tx.query(
    'insert into tamamo_processed_events (event_id) values ($1) on conflict do nothing returning event_id', [event.id]);
  if (inserted.rowCount === 0) return;                         // already handled - do nothing
  await tx.query(
    'insert into player_items (player_id, item_id, payment_id) values ($1, $2, $3) on conflict (payment_id) do nothing',
    [event.playerId, event.externalProductId, event.paymentId]);
});
res.sendStatus(200);
```

Unique `payment_id` is the belt and braces: one payment can never grant twice even if you lose the
event table.

## Respond fast

Return `2xx` within **10 seconds**. Do slow work after responding, or queue it. Anything else -
non-2xx, timeout, connection error, redirect (redirects are never followed) - is a failure.

## Retries

Failed deliveries are retried with exponential backoff: 30 s, 2 min, 10 min, 30 min, 1 h, 2 h, 4 h,
8 h, 12 h (10 attempts, about a day and a half). After that the delivery is **exhausted**; fix your
endpoint and press **Redeliver** in the dashboard (Webhooks → deliveries). Every attempt - status
code, error, duration - is in the delivery history.

## Endpoint rules

- `https` required (test-mode endpoints may use `http`, but it is not recommended).
- Must resolve to a public internet address. `localhost`, private and link-local addresses are
  refused. For local development, use a tunnel (`cloudflared`, `ngrok`) and register its https URL.
- Test-mode endpoints receive test events only; live endpoints receive live events only.
- The signing secret is shown once. **Rotate** in the dashboard if it leaks; update
  `TAMAMO_WEBHOOK_SECRET` right after rotating (deliveries are signed with the new secret immediately).

## Not using webhooks?

You can poll `GET /api/v1/payments/{id}` from your server until `status` is terminal, and grant on
`confirmed` with the same idempotency rules. Webhooks are still recommended: polling misses
payments whose players closed the game.
