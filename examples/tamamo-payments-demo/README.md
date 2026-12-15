# Tamamo Fishing - Tamamo Payments demo

A complete, runnable game that sells items for GRAM:

```
Game (public/game.js)
 ↓  @tamamo/sdk + TON Connect
GRAM wallet payment (player approves in their wallet)
 ↓
Tamamo verifies the transfer on chain
 ↓  signed webhook
Game server (src/server.js) verifies the signature
 ↓
Backend grants the item exactly once (src/store.js)
```

Items (all real game use cases): **Expansion Pack** 10 GRAM (DLC) · **Golden Fishing Rod** 5 GRAM
(cosmetic) · **1,000 Coins** 2 GRAM (currency) · **Shadow Knight** 25 GRAM (character) ·
**Premium Game Pass** 15 GRAM (access).

## Run it (test mode, free)

1. In Tamamo: **Developers → your project**:
   - Settings: set a **test receiving wallet** (a testnet wallet you control).
   - API Keys: create a **test secret key** and a **test publishable key**.
   - Webhooks: add `<PUBLIC_URL>/api/tamamo/webhook` for test mode; copy the signing secret.
2. Configure and start:

   ```bash
   cp .env.example .env      # fill in the four TAMAMO_ values and PUBLIC_URL
   npm install
   npm run setup-products    # creates the five products in your project
   npm start                 # http://localhost:3000
   ```

3. Wallets and webhooks need a public https URL. In development:
   `cloudflared tunnel --url http://localhost:3000`, then set `PUBLIC_URL` to the tunnel URL and
   register `<tunnel>/api/tamamo/webhook` in the dashboard.
4. Open the game, connect a **testnet** wallet (free coins: [@testgiver_ton_bot](https://t.me/testgiver_ton_bot)),
   and buy something. Or skip the wallet: create a payment with **Buy**, then in the dashboard open it under
   **Payments** and press **Simulate → Confirm**.

## What to read in the code

| File | Shows |
|---|---|
| `src/server.js` `/api/shop/buy` | Creating a payment on the server for the signed-in player (secret key stays here) |
| `src/server.js` `/api/tamamo/webhook` | Raw body + `constructWebhookEvent` signature verification |
| `src/store.js` `applyEvent` | Idempotent granting: processed event ids + one grant per paymentId |
| `src/catalog.js` | externalProductId → in-game effect |
| `public/game.js` | `tamamo.purchase()` with `createPayment`, stage UI, player-friendly errors, refresh from server |
| `test/webhook.test.js` | Valid/invalid signatures, duplicate webhooks, failed/expired events, secrets never sent to the browser |

```bash
npm test
```

The demo's login is a random cookie so there is nothing to set up - a real game uses its own
authentication and passes its own player id to `payments.create`.
