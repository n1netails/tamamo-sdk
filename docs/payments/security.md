# Security

Tamamo Payments is a payment system. These rules are not optional.

## The five rules

1. **Never trust the client.** A game client saying "payment successful" is not evidence. Grant items
   only on a verified `payment.confirmed` webhook (or a `confirmed` status your *server* fetched).
2. **Secrets stay on servers.** `TAMAMO_SECRET_KEY` and `TAMAMO_WEBHOOK_SECRET` never appear in
   browser JavaScript, game source, Telegram Mini App code, downloadable game assets, or Git.
3. **Verify every webhook signature** with the raw body, constant-time comparison, and a 5-minute
   timestamp window.
4. **Be idempotent.** The same event can arrive twice. One payment must never grant twice.
5. **Integers only.** Amounts are strings of nanograms (`1 GRAM = 1000000000`). Never use floating
   point for money; never compute prices on the client.

## What is safe where

| Value | Example | Client (browser, game build) | Server |
|---|---|---|---|
| Project id | `fishing-legends` | ✅ | ✅ |
| Publishable key | `tm_live_pk_…` | ✅ | ✅ |
| Payment id + client secret | `pay_…`, `pay_…_secret_…` | ✅ (only the player's own payment) | ✅ |
| **Secret key** | `tm_live_sk_…` | ❌ **never** | ✅ env var `TAMAMO_SECRET_KEY` |
| **Webhook secret** | `whsec_…` | ❌ **never** | ✅ env var `TAMAMO_WEBHOOK_SECRET` |

Key prefixes are deliberate: anything with `_sk_` or `whsec_` in client code is a leak. Tamamo
refuses a secret key on client endpoints (`SECRET_KEY_IN_CLIENT`), and the SDK refuses to construct
`TamamoServer` in a browser. If a secret leaks: revoke it in the dashboard, create a new one, deploy.

## What Tamamo verifies before `confirmed`

- The transfer **exists** on chain, read by Tamamo's servers from a TON API - never from the client.
- It is on the **payment's network** (testnet for test keys, mainnet for live keys).
- It went to **your configured receiving wallet** for that mode.
- Its text comment equals the payment's unique **reference** (`Tamamo pay_…`). Amount + destination
  alone is never enough: two players buying the same item send the same amount to the same wallet.
- The **amount** is at least the price (less a 0.01 GRAM forwarding-fee tolerance). Underpayments are
  never confirmed and partial transfers are never summed.
- Where the deployment charges a platform fee, the price is split in the player's one transaction:
  your share to your wallet and the fee to Tamamo's, both carrying the same reference. Both must
  arrive. Tamamo never receives your share, so there is nothing for it to hold or forward.
- It did **not bounce** back to the payer.
- Its **transaction hash** has not been used for any other payment (unique in the database).
- Its block time is past the **finality delay** (status `confirming` until then).
- Only then, under a database row lock, does the payment become `confirmed`, with exactly **one**
  entitlement and **one** `payment.confirmed` event (both enforced by unique constraints).

For a payment in [your token](/docs/payments/tokens), the transfer has to arrive as a
`transfer_notification` from **your own jetton wallet for that token**. That address is derived
from the token's minter when the payment is created, and no other contract can send from it. The
same reference, amount and unused-hash rules apply, and token amounts must be exact.

## Prices cannot be tampered with

The client chooses *which* product; Tamamo takes the price from the product record. A modified game
client can at worst buy a different item at that item's real price.

## Wallets and keys

Players approve payments in their own wallet through **TON Connect**. Neither your game nor Tamamo
ever requests, receives or stores a private key or seed phrase. If any code asks a player for a seed
phrase, it is a scam.

## Tamamo's own protections

API keys are stored only as SHA-256 hashes; webhook secrets encrypted with AES-GCM. Every
configuration change and every verifier decision is in the project's audit log (without secrets).
Requests are rate limited per key and per IP. Webhook URLs are checked against private/internal
addresses at creation and before every delivery, and redirects are never followed. The dashboard is
reachable only by the project's owner; an API key cannot create keys or change where money goes.

## Telegram

**Telegram's rules require digital goods and services sold inside Telegram Mini Apps to be paid in
Telegram Stars.** Selling in-game items for GRAM inside a Mini App would violate them.

| Where the game runs | GRAM payments |
|---|---|
| Your website / web game | ✅ |
| External website or launcher | ✅ |
| N1neTails Browser | ✅ (web context) |
| Telegram Mini App | ❌ for digital goods - use Telegram Stars |

The SDK detects a Mini App (`window.Telegram.WebApp.initData`) and refuses to start a purchase, in GRAM or
in your token, with `TELEGRAM_STARS_REQUIRED`. In your Mini App build, hide those purchase buttons, sell through
Stars, or link players to your web version. Do not override this check
(`allowInsideTelegramMiniApp`) unless your use is not a digital good under Telegram's current terms -
check those terms, they change.

## Checklist before going live

- [ ] No `_sk_` or `whsec_` value anywhere in client code or the repository (`git grep -n "tm_live_sk_\|whsec_"`).
- [ ] Secrets in server env vars / secret manager, not in `.env` files committed to Git.
- [ ] Webhook signature verified with the raw body.
- [ ] Granting is idempotent and transactional.
- [ ] Items granted only on `payment.confirmed`.
- [ ] Live receiving wallet is one you control, and it is active on mainnet.
- [ ] GRAM and token purchases disabled inside your Telegram Mini App build.
- [ ] Revenue you record keeps GRAM and token amounts apart (`event.currency`); a token amount is
      in the token's base units, not nanograms.
- [ ] If you run [Rewards](/docs/payments/rewards): only your server credits players (never the
      game client), each credit has a stable `reference`, and per-player caps and a withdrawal delay
      are set.
