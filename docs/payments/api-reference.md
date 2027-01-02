# Tamamo Payments API reference (v1)

This page is authoritative. If another page disagrees with it, this page wins. Do not call endpoints
that are not listed here.

- **Base URL:** `https://tamamogram.com`
- **Version:** every endpoint is under `/api/v1/`.
- **Format:** JSON in, JSON out. `Content-Type: application/json`.
- **Amounts:** always a **string of nanograms**. `1 GRAM = 1000000000` nanograms, so `"5000000000"` is 5 GRAM.
  Never use floating-point numbers for money. Display helpers (`amountGram`, `priceGram`) are for UI only.
- **Currency:** players pay in `"GRAM"`. A product's price may be set in a national currency
  (`fiatPrice` + `fiatCurrency`, e.g. `"4.99"` `"USD"`) where the deployment enables it; it is
  converted to GRAM when each payment is created, and the payment's `amount` is GRAM from then on.
  Where the deployment enables it, a product may also have a second price in **the project's own
  token** (`jettonPrice`): a payment created with `"currency": "JETTON"` (or the token's symbol) is
  paid in that token, and its amounts are then strings of the token's **base units** (see
  [Payments in your token](#payments-in-your-token)).
- **Ids:** prefixed strings: `pay_…` payment, `prod_…` product, `ent_…` entitlement, `evt_…` event,
  `we_…` webhook endpoint, `whd_…` delivery, `key_…` API key. Your own product ids
  (`externalProductId`) are accepted wherever a product id is.

## Authentication

Send a key as a bearer token:

```http
Authorization: Bearer tm_test_sk_...
```

| Key | Looks like | Where it may live | Can do |
|---|---|---|---|
| Publishable | `tm_test_pk_…` / `tm_live_pk_…` | Game client (browser, game build) | Read active products, create a payment, follow a payment it holds the `clientSecret` for |
| Secret | `tm_test_sk_…` / `tm_live_sk_…` | **Your server only** (env var `TAMAMO_SECRET_KEY`) | Everything in the server API |

The mode comes from the key: `test` keys pay on **TON testnet** with free coins; `live` keys pay on
**mainnet** with real GRAM. Keys are created in the dashboard (**Developers → your project → API Keys**).
A secret key is shown once, at creation.

Sending a secret key to a `/api/v1/client/` endpoint fails with `SECRET_KEY_IN_CLIENT`: if you see
that, the key has leaked into client code - revoke it and create a new one.

## Errors

Every error has this shape and a stable `code`:

```json
{
  "error": {
    "code": "PAYMENT_EXPIRED",
    "message": "This payment has expired. Create a new payment.",
    "docs": "https://tamamogram.com/docs/payments/api-reference#errors"
  }
}
```

| Code | HTTP | Meaning / what to do |
|---|---|---|
| `INVALID_REQUEST` | 400 | Malformed body or parameter. Read `message`. |
| `AUTHENTICATION_REQUIRED` | 401 | No `Authorization` header (or dashboard: not signed in). |
| `INVALID_API_KEY` | 401 | Unknown, malformed or revoked key. |
| `SECRET_KEY_REQUIRED` | 403 | Server endpoint called with a publishable key. |
| `PUBLISHABLE_KEY_REQUIRED` | 403 | Client endpoint called with the wrong key type. |
| `SECRET_KEY_IN_CLIENT` | 403 | A secret key reached a client endpoint. Revoke it now. |
| `FORBIDDEN` | 403 | Dashboard: you do not own this project. |
| `INVALID_PROJECT` | 404 | Project not found or unavailable. |
| `PAYMENTS_DISABLED` | 404 | Payments are not enabled on this deployment. |
| `MODE_UNAVAILABLE` | 409 | e.g. live mode on a testnet-only deployment. |
| `TEST_MODE_ONLY` | 403 | Simulation with a live key. |
| `PROJECT_NOT_CONFIGURED` | 409 | No receiving wallet for this mode. Set one in the dashboard. |
| `INVALID_PRODUCT` | 404 | No active product with that id / externalProductId. |
| `PRODUCT_ID_TAKEN` | 409 | `externalProductId` already used in this project. |
| `INVALID_AMOUNT` | 400 | Price not a positive integer nanogram string (or valid `priceGram`). |
| `PAYMENT_NOT_FOUND` | 404 | Unknown payment, or (client API) wrong `clientSecret`. |
| `PAYMENT_EXPIRED` | 409 | Payment expired. Create a new one. |
| `PAYMENT_ALREADY_COMPLETED` | 409 | Payment already paid / closed. |
| `PAYMENT_ALREADY_PROCESSED` | 409 | A transaction was already used for another payment. |
| `TRANSACTION_NOT_FOUND` | 404 | No matching transfer found on chain yet. |
| `TRANSACTION_MISMATCH` | 409 | A transfer with this payment's reference arrived for less than the price (appears as `failure.code`). |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Same `Idempotency-Key`, different request body. |
| `WEBHOOK_URL_INVALID` | 400 | Webhook URL must be https and public. |
| `WEBHOOK_NOT_FOUND` | 404 | Unknown webhook endpoint or delivery. |
| `RATE_LIMITED` | 429 | Slow down, retry with backoff. |
| `CHAIN_UNAVAILABLE` | 503 | TON API unreachable. Retry; nothing was charged by this call. |
| `INTERNAL_ERROR` | 500 | Retry; contact support if persistent. |
| `PRICE_UNAVAILABLE` | 503 | The product is priced in a national currency and no current exchange rate is available. Retry shortly; nothing was created. |
| `JETTONS_DISABLED` | 404 | This deployment does not take payments in tokens. |
| `CURRENCY_UNAVAILABLE` | 409 | The project accepts no token in this mode, `currency` names a different token, or the product has no token price. Buy with GRAM. |
| `INSUFFICIENT_BALANCE` | 409 | (`.../transaction`) The paying wallet holds less of the token than the price. Nothing was signed. |
| `REWARDS_DISABLED` | 404 | This deployment does not run Tamamo Rewards. |
| `REWARD_POOL_NOT_FOUND` | 404 | The project has no rewards pool switched on for the key's mode. |
| `REWARD_CAP_REACHED` | 409 | The credit is over the per-player or whole-pool daily cap. Nothing was credited. The message says what is left today. |
| `REWARD_POOL_EMPTY` | 409 | The pool's wallet does not hold enough to back the credit (balances owed plus unpaid withdrawals plus this). Nothing was credited; fund the pool. |
| `REWARD_BALANCE_TOO_LOW` | 409 | The player has not earned enough for that spend or withdrawal. |
| `WITHDRAWAL_NOT_FOUND` | 404 | No such withdrawal in this pool, or none due to pay. |
| `WITHDRAWAL_TOO_SMALL` | 400 | Below the pool's smallest withdrawal. |
| `WITHDRAWAL_ALREADY_PROCESSED` | 409 | The withdrawal was already paid, cancelled or rejected. |
| `REWARD_TOPUPS_DISABLED` | 404 | This deployment does not let players add tokens from their wallet (top-ups). |
| `TOPUP_NOT_FOUND` | 404 | No such top-up in this pool. |
| `WALLET_PROOF_INVALID` | 400 | The wallet proof failed: bad signature, wrong domain, unknown, expired or already used challenge, or an address that is not the signer. Ask for a new challenge and have the player connect again. |
| `SITE_CHECKOUT_UNAVAILABLE` | 409 | The project does not sell its items on its Tamamogram page. The owner turns it on in the payments dashboard. |
| `NFT_DISABLED` | 404 | This deployment does not mint game items as NFTs (or has no mint key). |
| `NFT_COLLECTION_REQUIRED` | 409 | The project has no active NFT collection for this mode. Deploy one from the payments dashboard first. |
| `NFT_NOT_FOUND` | 404 | No such NFT in a Tamamo collection, or it does not answer on chain. |
| `NFT_NOT_OWNER` | 403 | The wallet does not own this NFT (listing), or is not the seller (cancelling). |
| `LISTING_NOT_FOUND` | 404 | No such marketplace listing. |
| `LISTING_NOT_ACTIVE` | 409 | The listing is not for sale (still being deployed, sold or cancelled). |
| `BADGES_DISABLED` | 404 | This deployment does not run game badges. |
| `BADGE_NOT_FOUND` | 404 | The project has no badge with that key (or, claiming, no such badge or you have not earned it). |
| `BADGE_KEY_TAKEN` | 409 | The project already has a badge with that key. |
| `BADGE_LIMIT_REACHED` | 409 | The project has as many custom badges as it may have; archived ones count. |
| `BADGE_NOT_AWARDABLE` | 409 | The badge is archived or hidden, or it is a generic badge Tamamo awards itself. |
| `PLAYER_NOT_RESOLVABLE` | 400 | Tamamo cannot tell which Telegram account the player is. Send `telegramId`, or a `playerId` in the project's player id format. |
| `BADGE_REWARDS_DISABLED` | 404 | This deployment does not pay GRAM for badges. |
| `BADGE_REWARD_NOT_ALLOWED` | 409 | Only custom badges and the Supporter badge can carry a GRAM reward. |
| `BADGE_REWARD_FUND_REQUIRED` | 409 | Set up the project's badge reward fund first. |
| `BADGE_CLAIM_NOT_FOUND` | 404 | No such badge reward claim. |

The SDK adds client-side codes: `WALLET_REJECTED`, `WALLET_NOT_CONNECTED`, `WALLET_ERROR`, `WALLET_NO_RESPONSE`, `WALLET_PENDING`,
`INSUFFICIENT_FUNDS`, `NETWORK_MISMATCH`, `PAYMENT_FAILED`, `PAYMENT_TIMEOUT`,
`TELEGRAM_STARS_REQUIRED`, `WEBHOOK_SIGNATURE_INVALID`, `NETWORK_ERROR`, `CONFIGURATION_ERROR`.

## Payment statuses

| Status | Meaning | Terminal? |
|---|---|---|
| `created` | Internal origin state; you will not normally see it. | no |
| `awaiting_wallet` | Waiting for the player to approve. `transactionRequest` is present. | no |
| `submitted` | The client reported the wallet sent it. **Not proof of payment.** | no |
| `confirming` | Tamamo found the transfer on chain and is waiting out finality (seconds). | no |
| `confirmed` | **Paid.** Verified on chain. The only status that means "grant the item". | yes |
| `failed` | A transfer arrived but was wrong (e.g. underpaid → `TRANSACTION_MISMATCH`). | yes |
| `expired` | Nothing arrived before `expiresAt` (+ a short grace). | yes |
| `cancelled` | The player closed/rejected the wallet. If the transfer still arrives, it becomes `confirmed`. | no* |

"Pending" in UI terms = `awaiting_wallet`, `submitted` or `confirming`.

## Objects

### Payment

```json
{
  "id": "pay_01JB8Z4W6Q3V0K7M2N5P8R1S4T",
  "object": "payment",
  "status": "awaiting_wallet",
  "projectId": "fishing-legends",
  "productId": "prod_01JB8Y...",
  "externalProductId": "golden_rod",
  "productName": "Golden Fishing Rod",
  "amount": "5000000000",
  "amountGram": "5",
  "currency": "GRAM",
  "fiat": null,
  "mode": "test",
  "livemode": false,
  "network": "testnet",
  "playerId": "player_456",
  "createdVia": "server",
  "metadata": { "playerId": "player_456" },
  "destination": "0QAqKioq...",
  "fee": null,
  "reference": "Tamamo pay_01JB8Z4W6Q3V0K7M2N5P8R1S4T",
  "transaction": null,
  "transactionRequest": {
    "validUntil": 1791370800,
    "network": "-3",
    "messages": [
      { "address": "0QAqKioq...", "amount": "5000000000", "payload": "te6cckEBAQEAKwAAUgAAAABUYW1h..." }
    ]
  },
  "failure": null,
  "entitlementId": null,
  "simulated": false,
  "clientSecret": "pay_01JB8Z..._secret_...",
  "expiresAt": "2026-10-07T12:15:00Z",
  "createdAt": "2026-10-07T12:00:00Z",
  "updatedAt": "2026-10-07T12:00:00Z",
  "confirmedAt": null
}
```

- `transactionRequest` is a finished TON Connect request. Pass it **unchanged** to
  `tonConnectUI.sendTransaction(...)`. It is `null` once the payment is no longer awaiting the wallet.
- `clientSecret` is returned **only** by the create call. Give it to the game client that will pay.
- `createdVia: "client"` means the payment was created with a publishable key, so `playerId` is
  whatever the client claimed. Create payments from your server when the player's identity matters.
- `createdVia: "site"` means a signed-in Tamamogram user bought the item on the project's Tamamogram
  page. `playerId` is built from their Telegram account with the format you set in the dashboard
  (for example `tg_{telegramId}`), so it is as trustworthy as a Telegram sign-in.
- `transaction` (once found): `{ "hash", "lt", "at", "payer", "receivedAmount" }`.
- `fee` is `null` unless this Tamamo deployment charges a platform fee. When it does, `amount` is
  still the full price the player pays, and `fee` is `{ "amount", "amountGram", "developerAmount",
  "developerAmountGram", "destination", "transactionHash" }`. `transactionRequest.messages` then holds
  **two** transfers with the same comment - `developerAmount` to your wallet and `fee.amount` to
  Tamamo's - which the player approves once. The payment confirms only when both have arrived; your
  wallet receives `developerAmount`. The fee is fixed when the payment is created. Pass the request
  to the wallet unchanged: a request with the fee transfer removed is never confirmed.
- `fiat` is `null` unless the product is priced in a national currency. Then it is
  `{ "currency": "USD", "amount": "4.99", "rate": "2.5", "rateAt": "..." }`: the price the payment was
  converted from, the rate used (units of that currency per GRAM - `amount` is `fiat.amount / rate`
  GRAM, rounded **up** to 0.001 GRAM by default) and when that rate was observed. The GRAM `amount` is
  fixed at creation; a rate that moves afterwards never changes this payment.
- `failure` (when failed/expired): `{ "code", "message" }`.
- `currency` is `"GRAM"`, or `"JETTON"` for a payment in the project's token. Then `amount`,
  `fee.amount`, `fee.developerAmount` and `transaction.receivedAmount` are the token's base units,
  `amountGram` and the fee's `…Gram` fields are `null`, `transactionRequest` is always `null` (it
  depends on the paying wallet - see below), and `jetton` is
  `{ "master", "symbol", "decimals", "amountDisplay", "transactionRequestPath" }`. `jetton` is `null`
  for a GRAM payment.
- `nft` is `null` unless the product is minted as an NFT (below). Then it is
  `{ "collection", "buyer", "transactionRequestPath" }`: the project's collection, the wallet the NFT
  is minted to (`null` until it is chosen), and where to ask for the request. Like a token payment,
  `transactionRequest` is `null` until the paying wallet is known: the mint is signed for that wallet.

### Product

```json
{
  "id": "prod_01JB8Y...",
  "object": "product",
  "externalProductId": "golden_rod",
  "name": "Golden Fishing Rod",
  "description": "Catches legendary fish.",
  "imageUrl": "https://tamamogram.com/media/b/01JB8Y...-3f9a1c.png",
  "pricing": "gram",
  "price": "5000000000",
  "priceGram": "5",
  "currency": "GRAM",
  "fiatPrice": null,
  "fiatCurrency": null,
  "jettonPrice": "150000000000",
  "jettonPricing": "fixed",
  "jettonDiscountPercent": null,
  "jetton": { "master": "EQDvZinj...", "symbol": "TONFISH", "decimals": 9,
              "price": "150000000000", "priceDisplay": "150" },
  "status": "active",
  "metadata": {},
  "mintAsNft": false,
  "nft": null,
  "serverOnly": false,
  "createdAt": "...",
  "updatedAt": "..."
}
```

`mintAsNft` is `true` when buying the product mints it as an NFT (set in the dashboard only; see
[Game items as NFTs](#game-items-as-nfts)). `nft` is how it looks as an NFT, `null` until you set any
of it: `{ "animationUrl", "animationType", "backdrop": { "center", "edge" }, "symbolUrl", "imageUrl" }`, each part
`null` when unset; `imageUrl` there is the still picture wallets show, with backdrop and symbols drawn
in.

`serverOnly` is `true` when only a payment created with your secret key can sell the product (set in
the dashboard only). It is then left out of `GET /api/v1/client/products`, what your project page sells and
`GET /api/nfts/mintable`, and starting a payment for it any other way answers `SECRET_KEY_REQUIRED`.

`imageUrl` is `null` until you upload a picture (below); it always points at Tamamo's own media store.

`pricing` is `"gram"` for a fixed GRAM price or `"fiat"` for a price in a national currency. For
`"fiat"`, `fiatPrice` and `fiatCurrency` hold the price you set (e.g. `"4.99"`, `"USD"`), and `price` /
`priceGram` are what a payment created **now** would ask for - indicative only, and `null` when no
current rate is available. Show players `fiatPrice` or the payment's own `amountGram`, never a cached
`priceGram`.

`jettonPrice` is the product's second price in the project's token, in base units, or `null` when it
sells for GRAM only. `jetton` repeats it with the token it is in, for the mode of the key that asked;
it is `null` when that mode accepts no token (or the product has no token price).

`jettonPricing` is `"fixed"` for a set token price, `"discount"` for one that follows the GRAM price,
or `null`. For `"discount"`, `jettonDiscountPercent` is how much cheaper than GRAM (e.g. `"25"`), and
`jettonPrice` is what a payment created **now** would ask - `null` when there is no usable pool price.

`name`, `description`, the picture and the price may be shown publicly. If the project owner turns on
**Settings → Items on your Tamamo page** in the dashboard, every `active` product is listed on the
project's Tamamo page with a link into the game. `externalProductId` and `metadata` are never shown
there. Products are shared by test and live mode, so archive test-only products before turning it on.

### Entitlement

`{ "id": "ent_…", "object": "entitlement", "paymentId", "productId", "externalProductId", "playerId", "mode", "wallet", "source", "nft", "grantedAt", "revokedAt" }`

- `wallet` is the wallet that paid, in user-friendly non-bounceable form for the entitlement's
  network, or `null` for token (jetton) payments, simulated payments and older entitlements.
- `source` is `"tamamogram"` when the item was bought on the project's Tamamogram page, otherwise `"api"`.
- `nft` is `{ "collection", "buyer" }` when the purchase minted an NFT (see
  [Game items as NFTs](#game-items-as-nfts)), otherwise `null`: the collection contract (bounceable)
  and the wallet the item was minted to (non-bounceable). The NFT can be transferred or resold, so
  check who holds it now before granting something for as long as it is held.

### List

`{ "object": "list", "data": [...], "hasMore": false, "total": 3 }`

## Server API (secret key)

### `GET /api/v1/project`

The project and mode for this key, and `readyForPayments` (whether a receiving wallet is set).

### `GET /api/v1/products`

Active products. `?includeArchived=true` for all.

### `POST /api/v1/products`

```json
{ "externalProductId": "golden_rod", "name": "Golden Fishing Rod", "priceGram": "5", "description": "optional", "metadata": {} }
```

Give **exactly one** of `price` (nanogram string, e.g. `"5000000000"`) or `priceGram` (decimal string,
max 9 decimals, e.g. `"2.5"`). `externalProductId`: 1-64 chars, letters, digits, `_ . : -`; unique per
project; cannot be changed later. Max price 100000 GRAM. Returns `201` + Product.

**Pricing in a national currency** (where the deployment enables it): give `fiatPrice` and
`fiatCurrency` instead of `price` / `priceGram`.

```json
{ "externalProductId": "golden_rod", "name": "Golden Fishing Rod", "fiatPrice": "4.99", "fiatCurrency": "USD" }
```

- `fiatCurrency`: an ISO 4217 code the deployment offers (by default USD, EUR, GBP, JPY, CAD, AUD, CHF,
  INR, BRL, KRW, SGD; the dashboard lists them). Pick the one your players think in.
- `fiatPrice`: a decimal string with no more places than the currency has (`"4.99"` USD, `"500"` JPY).
- Each payment converts at the current market rate - GRAM/USD from the exchange Tamamo reads, then
  USD to your currency from daily reference rates - and rounds the GRAM amount **up**, so you never
  receive less than your price at that rate. The player still pays, and you still receive, GRAM.
- If no fresh rate is available, creating a payment for the product fails with `PRICE_UNAVAILABLE`
  (503); retry later. Creating the product itself does not need a rate.
- Not enabled on this deployment: `INVALID_REQUEST`.

**A second price in your project's token** (where the deployment enables it, once the token is
chosen in **Payments → Settings**): add `jettonPriceTokens` (a decimal in the token, e.g. `"150"`)
or `jettonPrice` (its base units, e.g. `"150000000000"` for 150 tokens with 9 decimals). The product
keeps its GRAM price; players choose which to pay.

**A token price that follows GRAM** (where the deployment enables it): instead of a fixed amount, give
`jettonDiscountPercent`, how much cheaper than the GRAM price - `"0"` to `"99"`, up to two decimals
(`"25"`, `"12.5"`). Each payment in the token converts the product's GRAM price at the token's market
price (a token created on Tamamo: its bonding curve or pool, as its token page shows; any other
jetton: its exchange pool), takes the discount off, and rounds down to three significant figures. A fiat-priced product is
quoted in GRAM at the current rate first, exactly as a GRAM payment for it would be.

- The amount is fixed on the payment when it is created; later pool moves do not change it.
- When the pool is too thin (below the coins minimum liquidity) or its price is out of date, or a
  fiat product has no current rate, a token payment fails with `PRICE_UNAVAILABLE` (503); GRAM
  payments still work. Test mode uses your live token's pool price.
- A fixed price and a discount together are `INVALID_AMOUNT`; setting one replaces the other. Not
  enabled on this deployment: `INVALID_REQUEST`.

### `GET /api/v1/products/{productId}`

`productId` = `prod_…` or your `externalProductId`.

### `PATCH /api/v1/products/{productId}` (or `POST` to the same path)

Any of `name`, `description`, `price`/`priceGram`, `fiatPrice`/`fiatCurrency`,
`jettonPrice`/`jettonPriceTokens` or `jettonDiscountPercent` (`jettonPrice: ""` removes the token price), `status` (`active`/`archived`),
`metadata`. Repricing never changes existing payments. Sending `price` or
`priceGram` switches a product to a fixed GRAM price; sending `fiatPrice` switches it to a national
currency (`fiatCurrency` may be left out to keep the current one). Sending both kinds is
`INVALID_AMOUNT`.

### `POST /api/v1/products/{productId}/archive`

Archived products cannot be bought.

### `POST /api/v1/products/{productId}/image`

Sets or replaces the product's picture. Send `multipart/form-data` with the file in a part named
`image`: PNG or JPEG, at least 64x64 pixels, up to 10 MB. Tamamo decodes it, resizes it to at most
512 px, re-encodes it and serves it itself - there is no way to point a product at an image URL of
your own. Returns the product with its new `imageUrl`. A refused file returns `INVALID_REQUEST` and
leaves the old picture in place. Each project can upload 60 images an hour (API and dashboard combined).

```bash
curl -X POST https://tamamogram.com/api/v1/products/golden_rod/image   -H "Authorization: Bearer $TAMAMO_SECRET_KEY"   -F "image=@golden-rod.png"
```

SDK: `await tamamo.products.setImage('golden_rod', await readFile('golden-rod.png'))`.

### `DELETE /api/v1/products/{productId}/image` (or `POST .../image/remove`)

Removes the picture; `imageUrl` becomes `null`. SDK: `tamamo.products.removeImage(id)`.

### `POST /api/v1/payments`

Create a payment. **Recommended flow:** your server authenticates the player, creates the payment,
and returns `id` + `clientSecret` to the game client.

Headers: optional `Idempotency-Key: <your order id>` - retrying with the same key and body returns
the same payment (same `clientSecret`); a different body returns `IDEMPOTENCY_KEY_REUSED`.

```json
{ "productId": "golden_rod", "playerId": "player_456", "metadata": { "server": "eu-1" } }
```

- `productId`: `prod_…` or your `externalProductId` (or send `externalProductId` instead).
- `playerId` (optional, 1-128 visible ASCII chars): returned in webhooks. Also read from `metadata.playerId`.
- `metadata` (optional): JSON object up to 2 KB, returned in webhooks.
- `currency` (optional): `"GRAM"` (default), or `"JETTON"` / the token's symbol to pay the product's
  token price. Part of the idempotency check.

The price is always the product's stored price (for a national-currency product, converted at
creation - see `fiat` on the Payment). Returns `201` + Payment (with `clientSecret` and
`transactionRequest`). Payments expire after 5 minutes by default.

### `POST /api/v1/payments/{paymentId}/transaction`

For a payment in the project's token: the TON Connect request that pays it **from one wallet**.
Body `{ "wallet": "<the paying wallet's address>" }`. Returns a `transactionRequest`
(`validUntil`, `network`, `messages`) to pass to the wallet unchanged, or `INSUFFICIENT_BALANCE` when
that wallet visibly holds too little. The client endpoint below does the same with the client
secret; `Tamamo.purchase()` calls it for you.

The same call serves a payment that mints an NFT (`nft` not `null`): the request then mints the item
to that wallet. The first wallet asked for is fixed on the payment; asking again with it returns the
same request, and another wallet is refused (`INVALID_REQUEST`).

### `GET /api/v1/payments/{paymentId}`

Returns the payment. If it is still open, Tamamo checks the chain first (at most every few seconds
per payment). `?refresh=false` skips the check.

### `GET /api/v1/payments`

`?status=confirmed&playerId=player_456&page=0&limit=25` (limit ≤ 100). Newest first.

### `POST /api/v1/payments/{paymentId}/cancel`

Cancel an unpaid payment. A payment the wallet already sent cannot be cancelled.

### `GET /api/v1/entitlements?playerId=player_456`

What a player owns, newest first (without `playerId`: the latest 100). Use it to restore purchases.

`GET /api/v1/entitlements?wallet=<address>` lists what a wallet paid for instead (latest 100). Any
address form works. Pass either `playerId` or `wallet`, not both (`INVALID_REQUEST`). Only call it with
a wallet the player has proved they control (below), because wallet addresses are public.

### `POST /api/v1/wallet-proofs/challenges`

Starts a TON Connect proof. Returns `201` with
`{ "object": "wallet_proof_challenge", "payload": "<64 hex chars>", "expiresAt" }`. Pass `payload` to
TON Connect as the `tonProof` request when the player connects. A challenge lasts 10 minutes and
works once.

### `POST /api/v1/wallet-proofs/verify`

```json
{
  "address": "0:ab…",
  "proof": { "timestamp": 1765650000, "domain": { "lengthBytes": 15, "value": "fishing.example" },
             "payload": "<the challenge payload>", "signature": "<base64>" },
  "domains": ["fishing.example"]
}
```

`address` and `proof` are what TON Connect returns (`account.address`, `connectItems.tonProof.proof`).
`domains` lists the hosts your game runs on (1 to 5); the proof must name one of them. Tamamo checks
the signature against the wallet's public key on chain, the domain, the age and the challenge, and
uses the challenge up whatever the result. Returns
`{ "object": "wallet_proof", "address": "<non-bounceable>", "addressRaw": "0:…", "verified": true }`, or
`WALLET_PROOF_INVALID`. Then list that wallet's entitlements as above.

### `POST /api/v1/test/payments/{paymentId}/simulate` (test keys only)

```json
{ "outcome": "confirm" }
```

`outcome`: `confirm` | `confirm_delayed` (sits in `confirming` ~30 s) | `underpay` (→ `failed`,
`TRANSACTION_MISMATCH`) | `expire`. Goes through the real confirmation path: entitlement, event and
webhooks are exactly what production sends, with `"simulated": true`.

## Client API (publishable key)

CORS is open on these endpoints; they are meant to be called from game clients.

| Method & path | Notes |
|---|---|
| `GET /api/v1/client/config` | `projectId`, `projectName`, `mode`, `network`, `chainId` (`-3`/`-239`), `jetton` (`{ master, symbol, decimals }` or `null`) |
| `GET /api/v1/client/products` | Active products |
| `POST /api/v1/client/payments` | Body as server create (no idempotency). Returns `clientSecret`. `createdVia: "client"`. Rate limited per IP. |
| `GET /api/v1/client/payments/{id}` | Header `X-Tamamo-Client-Secret: <clientSecret>`. Checks chain when open. |
| `POST /api/v1/client/payments/{id}/submitted` | Header as above. Body `{ "boc": "<signed BOC from the wallet>" }`. Informational only: moves to `submitted`, never confirms. |
| `POST /api/v1/client/payments/{id}/transaction` | Header as above. Body `{ "wallet": "<address>" }`. A token payment's request to sign, for that wallet. |
| `POST /api/v1/client/payments/{id}/cancel` | Header as above. The player rejected/closed the wallet. |

## Buying on Tamamogram

When the deployment sets `TAMAMO_PAYMENTS_PUBLIC_ITEMS` and `TAMAMO_PAYMENTS_SITE_CHECKOUT`, a project
owner can sell its listed items on its Tamamogram page: in the payments dashboard, under items, set the
player id format (it must contain `{telegramId}` once, for example `tg_{telegramId}`) and the project
needs a wallet for that mode. Live mode is used on a mainnet deployment, test mode otherwise.

The page calls two endpoints with the user's Tamamogram session (not an API key):

| Method & path | Notes |
|---|---|
| `POST /api/projects/{slug}/items/{productId}/buy` | Needs a signed-in user. Creates a payment with `createdVia: "site"` and the player id from the format. Returns `201` with the payment and its `clientSecret`. Not offered inside Telegram. Optional body `{ "wallet" }`, required for an item that mints an NFT: the payment then comes back with its `transactionRequest` for that wallet. |
| `GET /api/projects/{slug}/purchases/{paymentId}` | Header `X-Tamamo-Client-Secret`. The payment, checked on chain while open. |

Your game gets the usual `payment.confirmed` webhook, and the entitlement is found both by player id
and by the paying wallet. A game that keys players by Telegram account delivers it with no change; any
other game can restore by wallet with a wallet proof.

`GET /api/projects/{slug}/items` also returns `nftCollection` (`{ "address", "royaltyBps", "network" }`
or `null`), and each item `mintsAsNft`.

## Game items as NFTs

Where the deployment sets `TAMAMO_NFT_ENABLED` (`GET /api/config` → `"nftMarketplace": true`), a
project can sell items as NFTs: buying one mints a standard TON NFT (TEP-62/64, with TEP-66
royalties) to the wallet that pays, which the player can keep, transfer or resell on
[tamamogram.com/nfts](/nfts). **The collection, item and sale contracts are Tamamo's own and have not
been audited yet.**

1. **Deploy the collection** (once per project and mode) from the payments dashboard. Its payout
   wallet is the project's receiving wallet for that mode; you choose the resale royalty (up to the
   deployment's maximum, 10% by default). Both are fixed for good once it is deployed. The dashboard
   calls `POST /api/v1/dashboard/projects/{slug}/nft-collection` with
   `{ "royaltyBps": 500, "wallet": "<the wallet that signs>", "mode": "live" }` (`mode` optional) and
   gets `{ "collection": { "address", "status": "pending", "royaltyBps", "network", "mode" },
   "transactionRequest" }`: one message with a `stateInit`. The collection turns `active` once Tamamo
   sees it on chain running the expected code with the expected data.
2. **Mark products** "Mint as NFT" in the dashboard (`mintAsNft` on dashboard product create/update).
   Only GRAM-priced products can be minted; a token (`currency: "JETTON"`) payment for one is refused
   with `CURRENCY_UNAVAILABLE`. Until the collection is active they sell as ordinary items.
3. **Payments** for such a product carry `nft` and are paid through
   `POST .../payments/{id}/transaction { "wallet" }` (`Tamamo.purchase()` does this). The request is
   one message to the collection: the price plus 0.1 GRAM for the mint, whose unused part comes back.
   The collection deploys the NFT to the buyer and, in the same transaction, sends your share to your
   wallet and Tamamo's fee to Tamamo's, each with the payment's `reference`. So the payment is matched
   and confirmed exactly as any GRAM payment (see below), and Tamamo never holds the money. The
   entitlement's `wallet` is the buyer, and its `nft` is `{ "collection", "buyer" }`. Webhooks carry
   `"nft": { "collection", "buyer" }`.

The mint is signed by Tamamo for one collection, one buyer and one payment: the collection refuses
it if it was signed for another collection, sent by another wallet, or sent after the payment
expired. `GET /api/config` also publishes `"nftFeeBps"`: Tamamo's fee on a mint and on a resale, in
basis points of the price (the same rate as the payment fee; `0` when Tamamo takes none).

Each NFT's metadata is served by Tamamo from your product: name, description and picture
(`/api/nfts/metadata/{projectId}/prod_….json`; the collection's from the project), and `lottie` when
the product has an animation (`animation_url`, `content_url` and `content_type` for a video).
`attributes` holds the game, the item's `externalProductId`, and the traits in the product's
`metadata.nftAttributes`: up to 12 short texts or numbers. It is served live, so a change reaches NFTs already minted.

**How an item looks.** Set in the dashboard only, the same for every copy, under
`/api/v1/dashboard/projects/{slug}/products/{productId}/nft/`; each answers the product:

| Method & path | Notes |
|---|---|
| `POST animation` | Multipart, part `animation`: a Lottie file, JSON or gzipped `.tgs`, up to 1 MB, at most 60 seconds, 4096 px and 2000 layers. Fonts and expressions are removed; embedded PNG, JPEG or WebP pictures are kept, linked ones dropped. Served at `GET /api/nfts/animations/{sha256}.json` (public, any origin, cached for good) and named in the metadata as `lottie`. Or an MP4 video: H.264, up to 5 MB, at most 60 seconds, served from Tamamo's media store and named in the metadata as `animation_url` and `content_url`. Each replaces the other. |
| `POST animation/remove` | |
| `POST backdrop` | `{ "center": "#1f6feb", "edge": "#0b1b3a" }`, both `#rrggbb`; both `null` takes it off. |
| `POST symbol` | Multipart, part `symbol`: PNG or JPEG, at least 64x64. |
| `POST symbol/remove` | |

With a backdrop or symbol, the metadata's `image` is a still Tamamo draws: the backdrop, the symbol
twice in every 128 of 512 pixels, and the item's picture (or the project's logo) in the middle 72%.

## NFT marketplace

Public, no key; the requests are TON Connect requests for the wallet named in the body, passed to it
unchanged. Amounts are nanogram strings. Items, collections and sales are bounceable addresses,
wallets non-bounceable. The marketplace trades in live mode on mainnet, test mode on a testnet
deployment. `POST` endpoints are rate limited per IP like client payment creation.

| Method & path | Notes |
|---|---|
| `GET /api/nfts/listings?project=&origin=all\|tamamogram\|external&collection=&q=&sort=newest\|price_asc\|price_desc&limit=48&offset=0` | `{ "data": [listing], "total" }`, active listings only, `limit` ≤ 100. `origin` defaults to `all`; a `project` means game items only. `collection` is a collection address, a game's or another one's. `q` (up to 64 characters, case ignored) keeps listings whose item name or collection name contains it, and every item of a game whose name contains it. |
| `GET /api/nfts/mintable?project=&q=&sort=project\|newest\|price_asc\|price_desc&limit=48` | `{ "data": [mintable], "total" }`: the items games sell that mint an NFT when bought, from every project with an active collection whose items show on its page, or one `project`. `q` keeps items whose name, or whose project's name, contains it. `sort` defaults to `project`: projects by name, each project's items in its own order; the others order across every project. `limit` ≤ 100; `total` counts every match. |
| `GET /api/nfts/items?owner=&project=&limit=48` | `{ "data": [item] }`, game items only, newest first. `owner` any address form. |
| `GET /api/nfts/items/{address}` | One item, with its active `listing` or `null`. An NFT from another collection that has never been listed here is read from an indexer. `NFT_NOT_FOUND`. |
| `GET /api/nfts/wallet/{address}/items?limit=48` | `{ "data": [item] }`: every NFT the wallet holds now, from any collection, read from an indexer and cached for about a minute. `limit` ≤ 100. |
| `POST /api/nfts/listings` | `{ "itemAddress", "price", "wallet" }`, for a game item or any other TEP-62 NFT. The wallet must own the item now (read from the chain): `NFT_NOT_OWNER`. Returns `201` `{ "listing", "transactionRequest" }`: two messages, one approval - deploy the sale (`stateInit` and a small deposit) and transfer the NFT into it. The listing is `pending` until the NFT has arrived, then `active`. |
| `POST /api/nfts/listings/{id}/buy` | `{ "wallet" }` → `{ "transactionRequest" }`: the price plus 0.1 GRAM gas (the unused part comes back) to the sale. `LISTING_NOT_ACTIVE`. |
| `POST /api/nfts/listings/{id}/cancel` | `{ "wallet" }` (the seller) → `{ "transactionRequest" }`: takes the NFT back. |

An item: `{ "address", "collection", "collectionName", "index", "network", "origin", "owner", "name",
"description", "imageUrl", "animationUrl", "animationType", "backdrop", "symbolUrl", "productId",
"externalProductId",
"project": { "slug", "name", "iconUrl" },
"royaltyBps", "mintedAt", "listing", "attributes": [{ "name", "value" }] }`. `origin` is `tamamogram` for a game item minted here and
`external` for an NFT from any other collection. For an `external` item `project`, `productId`,
`externalProductId` and `mintedAt` are `null`; `collection` is `null` for a standalone NFT; `index`
is `null` when it does not fit a 64-bit integer; `royaltyBps` is the collection's royalty, `0` for
none, and `null` where it has not been read (in a wallet's list); `name`, `description`,
`collectionName` and `imageUrl` come from an indexer, may be `null`, and `imageUrl` is only ever an
`https:` or `http:` URL. `animationUrl` is an animation to play in place of the picture, read from
the item's own metadata (a Telegram gift's `lottie`, else `animation_url`, else Getgems'
`content_url`): always `https:`, and `null` when the item has none or has only something other than
the two kinds `animationType` names, `lottie` (Lottie JSON or a gzipped `.tgs`) or `video` (mp4 or
webm). For a game item they are the animation its creator uploaded (`lottie` or `video`), or `null`. `attributes` are a game
item's traits, empty for an external item.
`backdrop` (`{ "center", "edge" }`) and `symbolUrl` are a game item's backdrop and symbol, for drawing
behind its animation; `imageUrl` then already has them drawn in. Both are `null` for external items.
A game item's `collectionName` is its game's name. `external` means only
that Tamamogram did not mint it: nothing about such an item is verified by Tamamo beyond what is
listed below.

**NFTs from other collections.** Any standard TON NFT (TEP-62), such as one from a Getgems
collection or a Telegram gift, can be listed with the same `POST /api/nfts/listings`. Before it
builds the request the server reads the item on chain: it must be initialised (`NFT_NOT_FOUND`) and
owned by the wallet (`NFT_NOT_OWNER`), and the collection it names must return this item's address
for its index (`get_nft_address_by_index`), otherwise `INVALID_REQUEST`. An item with no collection
is accepted as standalone where the deployment allows it (`INVALID_REQUEST` where not). The royalty
is the collection's TEP-66 `royalty_params`: `price × numerator / denominator`, rounded down, paid
to the address the collection names; a collection whose numerator exceeds its denominator is
refused (`INVALID_REQUEST`), and a price that leaves the seller nothing after Tamamo's fee and the
royalty is refused (`INVALID_AMOUNT`). Tamamo's fee is the same rate as on game items. Indexer reads
(`GET /api/nfts/items/{address}` for an item not yet recorded, and the wallet list) are rate limited
per client: `RATE_LIMITED`.

A mintable item: `{ "item", "project": { "slug", "name", "iconUrl" }, "look", "collection",
"royaltyBps", "network" }`. `item` is the item exactly as `GET /api/projects/{slug}/items` lists it
(`mintsAsNft` is always `true`), and buying it is that endpoint's purchase,
`POST /api/projects/{slug}/items/{itemId}/buy` with the paying `wallet`; `buyable` is `false` where
the project does not sell on Tamamogram. `look` is how the NFT it mints looks: `{ "imageUrl",
"animationUrl", "animationType", "backdrop", "symbolUrl", "attributes" }`, the same fields an item minted from it
has.

A listing: `{ "id": "lst_…", "status", "price", "priceGram", "feeAmount", "royaltyAmount",
"sellerReceives", "seller", "saleAddress", "createdAt", "item" }`. `status` is `pending`, `active`,
`sold` or `cancelled` (also for a listing whose NFT never arrived).

**How a resale is split.** The sale contract holds the NFT and its terms: the price, Tamamo's fee
(the deployment's payment fee rate, none if it charges none), the creator's royalty from the
collection (none when the seller is the collection's payout wallet) and who receives each. Its
address is the hash of those terms, so they cannot change after listing. When a buyer pays, in that
one transaction the sale sends the royalty to the creator, the fee to Tamamo, `sellerReceives` to the
seller and the NFT to the buyer. Tamamo is never in the path of the money or the NFT. A sale is
listed only at the address Tamamo computed, and shown as `active` only once the NFT itself has
moved into it.

## Status endpoint (no auth)

`GET /api/v1/status` → `{ "paymentsEnabled": true, "modes": ["live","test"], "currency": "GRAM", ... }`.
Call it first to check the deployment takes payments.

## Webhooks

See [webhooks](/docs/payments/webhooks). Events: `payment.confirmed`, `payment.failed`,
`payment.expired`, `webhook.test`. Signed with `Tamamo-Signature: t=<unix>,v1=<hex HMAC-SHA256>`.

## Rate limits

Per instance, per minute: 300 requests per secret key, 600 per publishable key, 20 client payment
creations per IP. Exceeding returns `429 RATE_LIMITED`.

## How a transfer is matched to a payment

Each payment has a unique `reference` (`Tamamo pay_…`). The `transactionRequest` sends the price to
your receiving wallet with that reference as the transfer's **text comment**. Tamamo reads incoming
transfers to that wallet on the payment's network and accepts one only if: the comment equals the
reference exactly, the amount is at least the price (less a 0.01 GRAM forwarding-fee tolerance),
the transfer did not bounce, the transaction hash has not been used for any other payment, and its
block time is past the finality delay. Partial transfers are never added together.

## Payments in your token

Where the deployment enables it, a project can accept **its own token** beside GRAM - typically at a
lower price, to give players a reason to hold it. In live mode only the project's own deployed Tamamo
token can be chosen; in test mode any testnet jetton, so you can mint a test supply freely.

1. In the dashboard, **Payments → Settings → Your token**, accept the token for each mode.
2. Give products a token price (`jettonPriceTokens`, dashboard or API).
3. Create payments with `"currency": "JETTON"` (or the symbol, e.g. `"TONFISH"`).
4. The client connects the player's wallet, then asks `POST .../payments/{id}/transaction` with
   that wallet's address, and passes the answer to the wallet. `Tamamo.purchase()` does all of this.

**How it is matched.** A token transfer is a message to the payer's **own** jetton wallet, so the
request carries one TEP-74 `transfer` per recipient (your wallet, and Tamamo's when there is a fee):
your share to your receiving wallet, the payment's `reference` as the forwarded comment, and a little
GRAM attached for gas (0.05 by default per message; what is unused comes back to the player).
Tamamo then reads your receiving wallet and accepts a `transfer_notification` only if it was sent by
**your** jetton wallet for that token (derived from the token's minter when the payment was
created - no other contract can send from that address, and it notifies only after crediting
you), its comment equals the reference exactly, the amount is at least the price (no tolerance -
token amounts are exact), its transaction hash is unused, and it is past the finality delay.
Webhooks carry `"currency": "JETTON"` and `"jetton": { "master", "symbol", "decimals", "amount" }`.

The player still needs a little GRAM in their wallet for gas.

## Rewards (secret key)

Tamamo Rewards lets players **earn your token** from a pool that you - and anyone else - fund. Set the
pool up in the dashboard (**Payments → Rewards**): a wallet of its own (not your receiving wallet)
holding the token your project accepts in that mode, optional daily caps, a smallest withdrawal and a
withdrawal delay. Your project page then shows the pool with a **Fund the pool** button. The full guide
is [Rewards](/docs/payments/rewards.md).

Every amount is the token's **base units** as a string (`"1000000000"` is 1 token with 9 decimals).
Responses carry each amount as `{ "units": "...", "display": "1.5" }`. Every change takes a
`reference` - your own id for it, 1-128 visible ASCII characters, unique per pool - so a retry is
recorded once (`"replayed": true`); the same reference with a different request is
`IDEMPOTENCY_KEY_REUSED`. References starting with `tamamo:` are reserved.

### `POST /api/v1/rewards/credits`

`{ "playerId": "p_1", "amount": "50000000000", "reference": "checkin:p_1:2026-12-06", "reason": "daily" }`.
Credits must fit the per-player and whole-pool daily caps (UTC days) and what the pool's wallet holds:
balances owed + unpaid withdrawals + this credit ≤ the wallet's token balance (read from the chain at
most `balance-max-age` ago). Returns a `reward_change`: `{ entry, balance, replayed }`.

### `POST /api/v1/rewards/spends`

`{ "playerId", "reference", "productId" }` (the product's token price) or `{ "playerId", "reference", "amount" }`.
Takes earned tokens from the player's balance. No tokens move - they stay in the pool for others to
earn - and no payment or entitlement is created: **grant the item yourself** when this succeeds.

### `POST /api/v1/rewards/withdrawals`

`{ "playerId", "address", "reference", "amount"? }` - without `amount`, the whole balance. The amount
leaves the balance now and is paid on chain by the project owner from the pool wallet once the pool's
delay has passed (`availableAt`). Returns `{ withdrawal, balance, replayed }`.

### `POST /api/v1/rewards/withdrawals/{withdrawalId}/cancel`

Gives an unpaid withdrawal back to the player's balance.

### `GET /api/v1/rewards/withdrawals?status=requested&limit=50`

The pool's withdrawals, newest first. `status` is `requested`, `sent`, `cancelled` or `rejected`.

### `GET /api/v1/rewards/players/{playerId}`

`{ playerId, token, balance, earnedToday, dailyCap, minWithdrawal, withdrawalDelaySeconds, recent, withdrawals, topups }`.
`topups` says whether `POST /api/v1/rewards/topups` is available on this deployment.

### `POST /api/v1/rewards/topups`

`{ "playerId", "wallet", "amount", "reference" }`: the player adds tokens from their own wallet
(`wallet`, the address TON Connect reports) to their balance. Returns a `reward_topup_result`:
`{ topup, transactionRequest, replayed }`. `transactionRequest` is a TON Connect request that sends
`amount` from the player's jetton wallet **straight to the pool wallet**, with `topup.comment`
(`"Tamamo top-up <code>"`) as its comment. Pass it to the wallet unchanged. Nothing is credited by
this call. Tamamo credits the player when it reads that transfer arriving from the pool's own jetton
wallet, past finality: what arrived, once per transaction, as a `topup` entry. Top-ups are not
earnings, so the daily caps don't apply, and they don't show as contributions. A retry with the same
reference returns the same top-up. Once it is credited, `transactionRequest` is `null`.
`INSUFFICIENT_BALANCE` when the wallet holds less than `amount`.

### `GET /api/v1/rewards/topups/{topupId}`

A `reward_topup`: `{ id, status, amount, credited, wallet, comment, reference, transactionHash, creditedAt, createdAt }`.
`status` is `pending` until the tokens arrive, then `credited`. Poll it every few seconds after the
wallet signs.

### Public, no key

- `GET /api/projects/{slug}/rewards` - the pool a project page shows (live, else test): balance,
  contributed, contributors, earned, spent, players, recent and top contributors. 404 when none.
- `POST /api/projects/{slug}/rewards/fund` `{ "wallet", "amount" }` (`amount` a decimal, e.g. `"25"`) -
  a TON Connect request that sends that much of the token from `wallet` to the pool. The contribution
  counts once Tamamo sees the pool's own jetton wallet notify it on chain.

## Badges (secret key)

Players earn **badges** from your game and show them on their Tamamo profile. Generic badges
(`tamamo.library`, `tamamo.comment`, `tamamo.first-play`, `tamamo.long-play`, `tamamo.supporter`) are
switched on in the dashboard (**Payments → Badges**) and awarded by Tamamo. Custom badges are created
there or with the endpoints below, and awarded by your server. The full guide is
[Badges](/docs/payments/badges.md).

A player is named by `telegramId`, or by `playerId` when it fits the project's player id format (for
example `tg_{telegramId}`); send exactly one. A test key's awards are test awards and never show on
profiles. Awards and revocations are limited per key per minute (`RATE_LIMITED`).

### `GET /api/v1/badges`

Every badge the project has: `{ object: "list", data: [badge] }`. A `badge` is
`{ object, id, key, kind, name, description, imageUrl, enabled, awardable, hidden, archivedAt }`, with
`kind` `"generic"` or `"custom"`.

### `POST /api/v1/badges`

`{ "key": "first-boss", "name": "First Boss", "description": "Beat the first boss." }`. Makes a custom
badge and returns it (201). The key is up to 40 lowercase letters, digits, `-` and `_`, and cannot be
changed. Badges belong to the project, so either mode's key makes the same ones. Errors:
`BADGE_KEY_TAKEN` (409), `BADGE_LIMIT_REACHED` (409, the project's custom badges, archived ones
included, are at the limit), `INVALID_REQUEST` (400).

### `POST /api/v1/badges/{key}`

`{ "name": "...", "description": "..." }`, either field optional. Renames or redescribes a custom
badge and returns it. A generic badge's words are Tamamo's (`INVALID_REQUEST`).

### `POST /api/v1/badges/{key}/image`

A `multipart/form-data` upload with the picture (PNG or JPEG) in a part named `image`. Sets or
replaces the badge's art and returns the badge with its new `imageUrl`. Works for a generic badge
too, to give it your own art. Uploads share the project's hourly picture allowance with product
images (`RATE_LIMITED`).

### `POST /api/v1/badges/{key}/image/remove`

Takes the badge's art off and returns the badge.

Archiving a custom badge is final, so it is done in the dashboard only.

### `POST /api/v1/badges/{key}/awards`

`{ "playerId": "tg_123" }` or `{ "telegramId": 123 }`. Gives the player a custom badge. 201 with a
`badge_award` `{ object, badge, mode, playerId, telegramId, onTamamo, awardedAt, created: true }`; 200
with `created: false` when they already had it. `onTamamo` says whether the Telegram account has
signed in to Tamamo yet (the badge shows on their profile once they do).

### `POST /api/v1/badges/{key}/awards/revoke`

Same body. Takes a custom badge back, and rejects an unpaid GRAM claim for it. Returns
`{ object: "badge_award_revocation", badge, revoked }`.

### `GET /api/v1/badges/awards?playerId=tg_123` (or `?telegramId=123`)

The player's badges from your game, generic and custom, in the key's mode: a list of `badge_award`.

### GRAM rewards (dashboard)

A custom badge or Supporter can pay GRAM from a fund wallet the developer holds. This is set up and
paid from the payments dashboard (**Payments → Badges → GRAM rewards**), not with an API key: Tamamo
keeps the ledger, players claim on Tamamo to a wallet linked to their account, each claim waits out
the fund's review window, and the developer's fund wallet signs the payouts. Live mode, mainnet only.

### Public, no key

- `GET /api/projects/{slug}/badges` - the badges a listed game offers now, with how many people earned
  each (live), and the GRAM a badge pays where it does.
- `GET /api/users/{publicId}/game-badges` - a person's earned badges for their profile.
