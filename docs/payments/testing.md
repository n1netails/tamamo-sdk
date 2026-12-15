# Testing

You never need real GRAM to build and test an integration.

## Test mode

Test keys (`tm_test_…`) create payments on **TON testnet**. Testnet GRAM is free:

1. Tonkeeper → Settings → tap the logo 5-7 times → Dev mode → switch to a **Testnet** account.
2. Get coins from [@testgiver_ton_bot](https://t.me/testgiver_ton_bot).
3. Set that wallet (or another testnet wallet you control) as your **test receiving wallet** in the
   dashboard. It must have sent one transaction to be active.

Test and live are fully separate: keys, payments, webhooks and entitlements never mix.

## Simulating outcomes (no wallet at all)

For automated tests and CI, settle a test payment directly:

```bash
curl -X POST https://tamamogram.com/api/v1/test/payments/$PAYMENT_ID/simulate \
  -H "Authorization: Bearer $TAMAMO_SECRET_KEY" -H "Content-Type: application/json" \
  -d '{"outcome":"confirm"}'
```

```ts
await tamamo.test.simulate(payment.id, 'confirm');
```

| `outcome` | Result |
|---|---|
| `confirm` | `confirmed`, entitlement granted, `payment.confirmed` webhook |
| `confirm_delayed` | `confirming` for ~30 s, then `confirmed` (test your pending UI) |
| `underpay` | `failed` with `TRANSACTION_MISMATCH`, `payment.failed` webhook |
| `expire` | `expired`, `payment.expired` webhook |

Simulations use the same confirmation code as real transfers; webhooks carry `"simulated": true`.
The dashboard has the same buttons on each test payment (**Payments → payment → Simulate**).
Live keys cannot simulate (`TEST_MODE_ONLY`).

## Scenario checklist

| Scenario | How to produce it | Expected |
|---|---|---|
| Successful payment | Real testnet purchase, or `simulate confirm` | Webhook `payment.confirmed`, item granted once |
| Rejected transaction | Press **Reject** in the wallet | SDK throws `WALLET_REJECTED`; payment `cancelled`; no grant |
| Cancelled wallet connection | Close the wallet picker | SDK throws `WALLET_NOT_CONNECTED` |
| Wallet never answers | Disconnect the dApp inside the wallet, then buy from the game | SDK throws `WALLET_NO_RESPONSE` after 3 min on screen and disconnects; payment stays `awaiting_wallet` until it expires |
| Wallet sheet closed mid-approval | On Android, approve in the wallet, then press Back (or tap outside TON Connect's "confirm" sheet) as you return | TON Connect throws "Transaction was not sent"; the SDK keeps waiting and the purchase confirms with one transfer. With no approval, `WALLET_PENDING` after 2 min; the payment stays open |
| Insufficient balance | Use an empty testnet wallet | Wallet refuses; SDK throws `INSUFFICIENT_FUNDS` or `WALLET_ERROR` |
| Wrong network | Mainnet wallet with a test key | SDK throws `NETWORK_MISMATCH` before signing |
| Expired payment | Wait 5 min (plus a 2 min grace), or `simulate expire` | `payment.expired`; client gets `PAYMENT_EXPIRED` |
| Wrong amount | `simulate underpay` | `payment.failed`, `TRANSACTION_MISMATCH`; no grant |
| Wrong destination | Send GRAM to another wallet manually | Never matched; payment expires |
| Duplicate transaction | Tamamo-side: one tx can only confirm one payment | Covered by Tamamo's tests; your side: see next row |
| Duplicate webhook | Dashboard → delivery → **Redeliver** | Your handler returns 200 and grants nothing new |
| Webhook retry | Make your endpoint return 500, then fix it | Delivery history shows retries with backoff, then success |
| Webhook signature failure | Set a wrong `TAMAMO_WEBHOOK_SECRET` | Your handler returns 400; delivery retries |
| Delayed confirmation | `simulate confirm_delayed` | UI shows "Processing…" then confirmed |
| Telegram Mini App | Open the game inside Telegram | SDK throws `TELEGRAM_STARS_REQUIRED`; no payment created |

## Testing payments in your token

1. In test mode, choose any testnet jetton under **Settings → Your token**, and give a product a token
   price.
2. Create a payment with `currency: 'JETTON'` and settle it with `simulate`. Every outcome above works
   the same way, and the webhook carries `"currency": "JETTON"` with the amount in the token's base
   units.
3. For a real testnet purchase, the wallet needs some of the test token **and** a little testnet GRAM
   for gas.

| Scenario | How to produce it | Expected |
|---|---|---|
| Not enough of the token | Buy with a wallet holding less than the token price | SDK throws `INSUFFICIENT_BALANCE` before the wallet opens; nothing signed |
| Product without a token price | `currency: 'JETTON'` on a GRAM-only product | `CURRENCY_UNAVAILABLE`; no payment created |
| Your handler gets a token sale | `simulate confirm` on a token payment | Item granted once; any revenue you record stays separate from GRAM |

## Testing rewards

Rewards work in test mode with a test pool and the test token. Credits are checked against what the
pool wallet really holds on testnet, so fund it first. Use references such as `checkin:<player>:<day>`
to check that a retried credit is recorded once (`"replayed": true`). See [Rewards](/docs/payments/rewards).

## Testing your webhook handler offline

Sign your own payloads with the same algorithm:

```ts
import { signWebhookPayload } from '@tamamo/sdk/server';

const body = JSON.stringify({ id: 'evt_test_1', event: 'payment.confirmed', paymentId: 'pay_test_1',
  externalProductId: 'golden_rod', playerId: 'player_1', amount: '5000000000', currency: 'GRAM' });
const response = await fetch('http://localhost:3000/api/tamamo/webhook', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Tamamo-Signature': signWebhookPayload(body, 'whsec_local_test') },
  body,
});
// assert 200, item granted; post the SAME body again, assert 200 and nothing new granted
```

## End-to-end on testnet

1. Test keys + test receiving wallet + test webhook endpoint (via a tunnel).
2. Buy with a testnet wallet in your game.
3. Watch the payment in **Dashboard → Payments** move `awaiting_wallet → submitted → confirming →
   confirmed`, and the delivery appear under **Webhooks**.
4. Check the item appears in your game, and that redelivering the webhook does not duplicate it.

The sample game `examples/tamamo-payments-demo` includes automated tests of exactly this handler.
