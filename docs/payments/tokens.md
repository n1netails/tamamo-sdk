# Payments in your token

Your game can sell items for **its own token** as well as for GRAM. Each product keeps its GRAM
price and gets a second price in your token - usually lower, to give players a reason to hold it.
The player picks which one to pay. Everything else works as it does for GRAM: the tokens go
straight to your wallet, Tamamo verifies the transfer on chain, and your server gets a signed
`payment.confirmed` webhook.

```
Golden Hat
5 GRAM   or   150 TONFISH
```

This is switched on per deployment. `GET /api/v1/client/config` returns the token your project
accepts as `jetton`, or `null` when it accepts none.

## Which token

- **Live mode:** only your project's own token, deployed through Tamamo. Selling for somebody
  else's token would pass it off as yours.
- **Test mode:** any testnet jetton, so you can mint a test supply and try everything for free.

## Set it up

1. **Developers → your project → Settings → Your token**: choose the token for the mode. Test and
   live are set separately.
2. **Give products a token price**, in the dashboard's product form or from your server (below).
3. **Show both prices** in your shop (below).

`jettonPriceTokens` is a decimal in your token. `jettonPrice` takes base units instead
(`"150000000000"` for 150 tokens with 9 decimals):

```ts
await tamamo.products.create({
  externalProductId: 'golden_hat', name: 'Golden Hat', priceGram: '5', jettonPriceTokens: '150',
});
// Later: change it, or remove it with ''.
await tamamo.products.update('golden_hat', { jettonPriceTokens: '120' });
```

### Or: a percentage off the GRAM price

Rather than keep token prices in step with the market by hand, price a product at a discount off its
GRAM price (where the deployment enables it). In the dashboard, pick **% off GRAM** beside the token
price - or use **Price every active product at 10% / 25% / 50% off** above the product table. From
your server:

```ts
await tamamo.products.update('golden_hat', { jettonDiscountPercent: '25' });
```

Each token payment converts the GRAM price - or a fiat price, quoted in GRAM at the current rate - at
the token's market price (for a token created on Tamamo, the price its token page shows: its bonding
curve while it is on one, its pool after), takes 25% off and rounds down to three significant figures. The amount is
fixed on the payment when it is created. If the pool is too thin to trust or its price is out of
date, token payments fail with `PRICE_UNAVAILABLE` and players can still pay in GRAM. Test mode uses
your live token's pool price. Setting a fixed token price again switches the discount off.

Products carry `jetton: { symbol, decimals, price, priceDisplay }` for the current mode, or `null`
when they have no token price:

```ts
const products = await tamamo.getProducts();
for (const p of products) {
  render(p.name, `${p.priceGram} GRAM`, p.jetton && `${p.jetton.priceDisplay} ${p.jetton.symbol}`);
}
```

## Take a payment in your token

Create the payment with `currency`. Use `"JETTON"`, or your token's symbol, such as `"TONFISH"`:

```ts
// Your server (recommended)
const payment = await tamamo.payments.create(
  { productId: 'golden_hat', playerId: player.id, currency: 'JETTON' },
  { idempotencyKey: orderId },
);
return { id: payment.id, clientSecret: payment.clientSecret };
```

```ts
// Your game client: the same purchase() as for GRAM
await tamamo.purchase({
  createPayment: () => fetch('/api/shop/buy', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId: 'golden_hat', currency: 'JETTON' }),   // your server passes it on
  }).then((r) => r.json()),
});

// or, letting the client create it (playerId unverified):
await tamamo.purchase({ productId: 'golden_hat', currency: 'JETTON', playerId });
```

The price always comes from the product. A client can choose the currency, never the amount.

**What `purchase()` does for a token payment.** A token transfer is sent from the player's own
jetton wallet. The transaction therefore depends on who is paying, and the payment has no
`transactionRequest` of its own. `purchase()` connects the wallet first, asks Tamamo for the
request for that wallet, and passes it to the wallet unchanged. If the wallet holds too little of
your token, Tamamo answers `INSUFFICIENT_BALANCE` before anything is signed. Without the SDK, call
`POST /api/v1/client/payments/{id}/transaction` with `{ "wallet": "<address>" }`; see the
[API reference](/docs/payments/api-reference#payments-in-your-token).

**The player still needs a little GRAM** for network fees. About 0.05 GRAM is attached to each
transfer, and whatever is unused comes back to them.

## Grant the item

Exactly as for GRAM: on a verified `payment.confirmed` webhook. A token payment's event carries
`"currency": "JETTON"` and `"jetton": { "master", "symbol", "decimals", "amount" }`. The event's
`amount` is in the token's base units, not nanograms; `jetton.amount` is the same as a decimal for
display (`"150"`). If you record revenue, keep the two currencies apart.

```ts
if (event.event === 'payment.confirmed') {
  grant(event.playerId, event.externalProductId);           // same for both currencies
  if (event.currency === 'JETTON') recordTokenSale(event.jetton.symbol, event.amount);   // base units
  else recordGramSale(event.amount);
}
```

## Amounts

Token amounts are strings of the token's **base units**, scaled by its own `decimals`: with 9
decimals, `"150000000000"` is 150 tokens. Use the display fields Tamamo returns
(`priceDisplay`, `jetton.amountDisplay`) or divide using integers. Never use floating point.
Token amounts are exact: unlike GRAM, there is no forwarding-fee tolerance.

## How it is verified

Tamamo accepts a token transfer only if it arrives as a `transfer_notification` from **your own
jetton wallet for that token**. That address is derived from the token's minter when the payment is
created, and no other contract can send from it. The transfer also has to carry the payment's exact
reference as its comment, be for at least the price, use a transaction hash no other payment has
used, and be past finality. When the deployment charges a platform fee, both shares travel in the
player's one transaction, and the payment confirms only when both arrive.

## Test it

- Accept a testnet jetton for **test** mode and give a product a token price.
- `tamamo.test.simulate(payment.id, 'confirm')` settles a token payment through the real
  confirmation path, with the webhook your server will see in production.
- For a real testnet purchase, hold some of the test token and a little testnet GRAM in a testnet
  wallet.

## In your dashboard

Token sales are reported in the token, never mixed into GRAM:

- a revenue tile per token;
- a GRAM / token switch on the revenue charts;
- token amounts on top products, recent payments and all-time figures.

Where the deployment enables it, live token revenue also gets an estimate in GRAM at the token's
current pool price, marked "≈", plus an "All revenue ≈" figure. It is a valuation, not money
received: those players paid in your token.

## Let players earn it too

A token is more useful to players who can earn it as well as buy it. [Rewards](/docs/payments/rewards)
gives your game a pool of your token that players earn by playing, spend in your shop or withdraw.
