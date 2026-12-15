# JavaScript / TypeScript SDK

```bash
npm install @tamamo/sdk @tonconnect/ui
```

| Import | Runs in | Use for |
|---|---|---|
| `@tamamo/sdk` | Browser / game client | `Tamamo`: the purchase flow, product list |
| `@tamamo/sdk/server` | Node 18+ | `TamamoServer`, `constructWebhookEvent`, `signWebhookPayload` |
| `@tamamo/sdk/react` | React | `useTamamoPurchase` |
| `@tamamo/sdk/ui` | Browser, no framework | `mountBuyButton` |

Full type definitions are included.

## Client

```ts
import { Tamamo, TamamoError } from '@tamamo/sdk';

const tamamo = new Tamamo({
  publishableKey: 'tm_test_pk_...',                       // safe in client code
  tonConnectManifestUrl: 'https://your-game.example/tonconnect-manifest.json',
  // or: tonConnectUI: existingTonConnectUIInstance,
  // or: wallet: yourOwnWalletAdapter,
});

// Show the shop
const products = await tamamo.getProducts();   // [{ externalProductId, name, priceGram, jetton, ... }]
// p.jetton is { symbol, decimals, price, priceDisplay } when the product also sells for your token

// Buy - recommended: your server creates the payment for the signed-in player
try {
  const result = await tamamo.purchase({
    createPayment: () => fetch('/api/shop/buy', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'premium_sword' }),
    }).then((r) => r.json()),                              // must return { id, clientSecret }
    onStage: (stage) => render(stage),
  });
  // result.status === 'confirmed' -> update UI, then refresh inventory FROM YOUR SERVER
} catch (error) {
  if (error instanceof TamamoError) showMessage(error.playerMessage);
}
```

Simpler (client creates the payment; `playerId` unverified):

```ts
await tamamo.purchase({ productId: 'premium_sword', playerId: currentPlayerId });
```

### `purchase(options)`

| Option | Type | |
|---|---|---|
| `productId` | `string` | `prod_…` or your externalProductId. Client creates the payment. |
| `payment` | `{ id, clientSecret }` | A payment your server created. |
| `createPayment` | `() => Promise<{ id, clientSecret }>` | Ask your server to create one. |
| `playerId` | `string` | Only with `productId`. Unverified. |
| `currency` | `string` | Only with `productId`. `"GRAM"` (default), or `"JETTON"` / your token's symbol to pay the product's [token price](/docs/payments/tokens). A payment your server created already carries its currency. |
| `metadata` | `object` | Only with `productId`. |
| `onStage` | `(stage, payment) => void` | UI updates. |
| `walletResponseTimeoutMs` | `number` | Give up on a wallet that hasn't answered the approval request and disconnect it. Time in the wallet app doesn't count; the payment stays open. Default 180000; `0` waits forever. |
| `lateApprovalTimeoutMs` | `number` | After the wallet request was sent but the wallet flow ended without an answer (TON Connect's sheet closed, the connection dropped), keep watching for the transfer this long instead of failing: the player may already have approved it. A later `purchase()` of the same payment also waits this long for that request before sending another. Default 120000. |
| `confirmationTimeoutMs` | `number` | Default 300000. |
| `signal` | `AbortSignal` | Stop waiting. |

Resolves `{ paymentId, status: 'confirmed', externalProductId, payment }` once Tamamo has verified the
transfer. Rejects with `TamamoError` otherwise.

For a payment in your token, `purchase()` connects the wallet first, then fetches the transaction
for that wallet (`getTransaction`) before asking it to sign. You don't do anything differently.

### Other client methods

| Method | Returns |
|---|---|
| `getProducts()` | Active products with their prices, including `jetton` for a token price |
| `getConfig()` | `{ projectId, projectName, mode, network, chainId, jetton }`. `jetton` is the token this mode accepts beside GRAM, or `null` |
| `getTransaction({ id, clientSecret }, wallet)` | A token payment's request to sign, for that wallet. Only needed with your own wallet flow |

### Stages

`creating_payment` → `connecting_wallet` → `awaiting_wallet_confirmation` → `processing` →
`confirmed`; or `cancelled` / `failed` / `expired`. `stageLabel(stage)` returns player-friendly text:
"Connect your wallet", "Confirm the payment in your wallet", "Processing your payment…",
"Payment confirmed ✓".

### Errors

`error.code` is stable (see [API reference](/docs/payments/api-reference#errors));
`error.playerMessage` is safe to show players ("You cancelled the payment. Nothing was charged.").

| Code | Typical cause |
|---|---|
| `WALLET_REJECTED` | Player pressed Reject |
| `WALLET_NOT_CONNECTED` | Player closed the wallet picker |
| `WALLET_NO_RESPONSE` | Wallet never answered the approval request (usually a session the wallet has forgotten); the SDK disconnected it, so trying again reconnects |
| `WALLET_PENDING` | The request reached the wallet, then the wallet flow ended without an answer and no transfer arrived within `lateApprovalTimeoutMs`. It still confirms if the player approves it, so don't tell them nothing was charged |
| `INSUFFICIENT_FUNDS` | Not enough GRAM |
| `INSUFFICIENT_BALANCE` | Not enough of your token in the paying wallet (checked before signing) |
| `CURRENCY_UNAVAILABLE` | This mode accepts no token, or the product has no token price |
| `NETWORK_MISMATCH` | Wallet on the other network |
| `PAYMENT_EXPIRED` | Took too long |
| `TRANSACTION_MISMATCH` | Underpaid |
| `PAYMENT_TIMEOUT` | Still not confirmed when the SDK stopped waiting (may still confirm) |
| `TELEGRAM_STARS_REQUIRED` | Running inside a Telegram Mini App |

## The SDK is not the source of truth

`purchase()` resolving is a UI signal. **Grant items on your server** from the `payment.confirmed`
webhook. A player can modify client code; they cannot forge a signed webhook or an on-chain transfer.

## Without the SDK

Everything the SDK does is public API:

1. `POST /api/v1/client/payments` (or your server's create) → `id`, `clientSecret`, `transactionRequest`.
2. `tonConnectUI.sendTransaction(payment.transactionRequest)` - pass it unchanged.
3. `POST /api/v1/client/payments/{id}/submitted` with `{ boc }` (optional, for UI).
4. Poll `GET /api/v1/client/payments/{id}` with `X-Tamamo-Client-Secret` every 2-3 s until
   `confirmed`, `failed` or `expired`.

For a token payment, `transactionRequest` is `null`. After connecting the wallet, get the request
from `POST /api/v1/client/payments/{id}/transaction` with `{ "wallet": "<address>" }` and send that.

## Server

```ts
import { TamamoServer, constructWebhookEvent } from '@tamamo/sdk/server';

const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });

await tamamo.products.create({ externalProductId: 'shadow_knight', name: 'Shadow Knight', priceGram: '25' });
// Or a price in a national currency, converted to GRAM per payment (where the deployment enables it):
await tamamo.products.create({ externalProductId: 'gem_pack', name: 'Gem Pack', fiatPrice: '4.99', fiatCurrency: 'USD' });
// A second price in your project's token (where the deployment enables it):
await tamamo.products.update('shadow_knight', { jettonPriceTokens: '600' });
const payment = await tamamo.payments.create({ productId: 'shadow_knight', playerId: 'p1' }, { idempotencyKey: 'order-42' });
const tokenPayment = await tamamo.payments.create({ productId: 'shadow_knight', playerId: 'p1', currency: 'JETTON' });
const fresh = await tamamo.payments.retrieve(payment.id);
const owned = await tamamo.entitlements.list({ playerId: 'p1' });
await tamamo.test.simulate(payment.id, 'confirm');      // test keys only

// Rewards: players earn your token from the project's pool
await tamamo.rewards.credit({ playerId: 'p1', amount: '10000000000', reference: 'checkin:p1:2026-12-06' });
await tamamo.rewards.spend({ playerId: 'p1', productId: 'shadow_knight', reference: 'spend:order-43' });
const { balance } = await tamamo.rewards.player('p1');
```

| Namespace | Methods |
|---|---|
| `products` | `list`, `create`, `retrieve`, `update`, `archive`, `setImage`, `removeImage` |
| `payments` | `create`, `retrieve`, `list`, `cancel`, `transaction` (a token payment's request for a wallet) |
| `entitlements` | `list` (by `playerId`, or by a proven `wallet`) |
| `walletProofs` | `challenge`, `verify` - prove a player controls a wallet with TON Connect's `ton_proof` |
| `nfts` | `items` - game items minted as NFTs, by holder and project; see [NFTs](/docs/payments/nfts) |
| `rewards` | `credit`, `spend`, `withdraw`, `cancelWithdrawal`, `withdrawals`, `player` - see [Rewards](/docs/payments/rewards) |
| `test` | `simulate` (test keys only) |

See [Backend](/docs/payments/backend), [Webhooks](/docs/payments/webhooks) and
[Payments in your token](/docs/payments/tokens).

## Amount helpers

```ts
import { formatGram, toNanograms } from '@tamamo/sdk';
formatGram('2500000000');   // "2.5"
toNanograms('2.5');         // 2500000000n
```

These are for GRAM. A token amount is in that token's base units, with its own `decimals`. Show the
`priceDisplay` / `amountDisplay` / `display` fields Tamamo returns, rather than formatting it as GRAM.
