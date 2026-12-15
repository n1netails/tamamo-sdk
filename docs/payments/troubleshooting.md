# Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `PROJECT_NOT_CONFIGURED` | No receiving wallet for this mode | Dashboard → Settings → set the test (or live) wallet |
| "That wallet is not active on testnet yet" | A brand-new wallet has never sent a transaction | Send any small transaction from it, then save again |
| `INVALID_API_KEY` | Typo, revoked key, or a test key against a different deployment | Copy the key again; check you are using the right environment |
| `SECRET_KEY_REQUIRED` | A publishable key on a server endpoint | Use `TAMAMO_SECRET_KEY` on your server |
| `SECRET_KEY_IN_CLIENT` | A secret key in client code | **Revoke it now**, create a new one, keep it server-side |
| `INVALID_PRODUCT` | Wrong id, or the product is archived | `GET /api/v1/products`; ids are case-sensitive |
| `MODE_UNAVAILABLE` | Live mode on a testnet-only deployment | Use test keys, or the production deployment |
| `NETWORK_MISMATCH` | Wallet on mainnet with a test key (or vice versa) | Switch the wallet's network |
| Wallet opens, then nothing | Wallet cannot fetch your TON Connect manifest | Serve `tonconnect-manifest.json` over public https; `localhost` is unreachable from phones - use a tunnel |
| `WALLET_REJECTED` | The player pressed Reject | Normal. The payment is cancelled; let them try again |
| Payment stuck in `submitted` | Transfer not yet indexed, or it never broadcast | Wait up to a minute. If it reaches `expiresAt` + 2 min with nothing on chain, it expires |
| Payment `failed` with `TRANSACTION_MISMATCH` | Less than the price arrived | Tamamo never confirms underpayments. Refund from your wallet if appropriate |
| `PAYMENT_TIMEOUT` from the SDK | Confirmation took longer than the SDK waited | The payment may still confirm; your webhook will fire. Show "processing" and refresh later |
| `TELEGRAM_STARS_REQUIRED` | The game runs inside a Telegram Mini App | Sell with Telegram Stars there, or link to your web version. See [Security → Telegram](/docs/payments/security#telegram) |
| Webhook never arrives | URL unreachable, not https, private address, or test/live mismatch | Dashboard → Webhooks → Send test; read the delivery history error |
| `WEBHOOK_SIGNATURE_INVALID` | Wrong secret, or body was parsed before verifying | Use the raw body (`express.raw`), check `TAMAMO_WEBHOOK_SECRET` (rotating changes it) |
| Item granted twice | Handler not idempotent | Store processed `event.id`s and make `paymentId` unique in your grants table |
| Player charged twice for one payment | They approved the same request twice (a retry, or a page that reloaded on the way back from the wallet). Most often TON Connect's sheet closed as they approved, the game said the purchase failed, and they paid again; `@tamamo/sdk` 1.3.0 keeps waiting for that transfer instead (`lateApprovalTimeoutMs`) | The dashboard audit log shows `payment.extra_transfer` with the transaction; refund it from your wallet. Your server can avoid most of these by handing a retry the player's still-open payment instead of creating another |
| Player charged twice for a one-of-a-kind item | Two separate payments, both approved | Each confirms and each is a real payment; refund one. Reuse an open payment for retries (above) so a player never holds two for one item |
| `npm install @tamamo/sdk` fails | Package not yet published to your registry | Use the REST API directly (everything the SDK does is documented in the [API reference](/docs/payments/api-reference)), or install from the Tamamo repository's `packages/tamamo-sdk` |
| `CURRENCY_UNAVAILABLE` | A token payment, but this mode accepts no token, `currency` names another token, or the product has no token price | Choose the token under **Settings → Your token** for this mode, and give the product a token price |
| `INSUFFICIENT_BALANCE` | The paying wallet holds less of your token than the price | Normal. The player needs more of the token, or can pay in GRAM |
| Token payment: wallet refuses for lack of funds | The player has the token but no GRAM for gas | About 0.05 GRAM per transfer is attached for gas, and the unused part comes back. The player needs a little GRAM as well |
| `JETTONS_DISABLED` | This deployment does not take token payments | Sell in GRAM |
| Wallet does not open from inside the Tamamo player | Pop-ups are blocked in the player's frame for games without an active publishable key | Create a publishable key in the dashboard. See [Your game in the player](/docs/player) |
| `REWARD_CAP_REACHED` / `REWARD_POOL_EMPTY` | The credit is over a daily cap, or the pool wallet holds too little to back it | Wait for tomorrow (UTC), raise the caps, or fund the pool. See [Rewards](/docs/payments/rewards) |
| `RATE_LIMITED` | Too many requests | Back off; poll payments every 2-3 s at most |
| `CHAIN_UNAVAILABLE` | TON API outage | Retry. Open payments are re-checked automatically in the background |

## Still stuck?

Collect: payment id (`pay_…`), the error `code` and `message`, your mode (test/live), and the webhook
delivery history from the dashboard. Never share secret keys or webhook secrets - nobody at Tamamo
will ever ask for them.
