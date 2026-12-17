<!-- Paste this section into your game's AGENTS.md or CLAUDE.md. Source: https://tamamogram.com/docs/payments/AGENTS.template.md -->

## Tamamo Payments rules

This project sells items for GRAM with Tamamo Payments. When touching purchase code:

- **Docs are authoritative:** https://tamamogram.com/docs/ai-integration.md and
  https://tamamogram.com/docs/payments/api-reference.md. Do not invent endpoints, fields or error codes.
- **Secrets are server-only.** `TAMAMO_SECRET_KEY` (`tm_*_sk_*`) and `TAMAMO_WEBHOOK_SECRET` (`whsec_*`)
  must never appear in client code, game assets, `VITE_`/`NEXT_PUBLIC_`/`REACT_APP_` variables, logs, or Git.
  Only the publishable key (`tm_*_pk_*`) may be in the client.
- **Never trust the client.** Grant items only after a verified `payment.confirmed` webhook (or a
  `confirmed` status fetched by the server). Never from `purchase()` resolving or any client flag.
- **Verify webhook signatures** using the raw body, constant-time comparison and the 5-minute window
  (`constructWebhookEvent` in `@tamamo/sdk/server`).
- **Idempotent grants:** dedupe on event `id`; `paymentId` unique in the grants table; one DB transaction.
- **Integer amounts:** nanogram strings (`1 GRAM = 1000000000`); a payment in the project's token
  (`currency: "JETTON"`) is in that token's base units. No floating point, and never add token amounts
  to GRAM. Prices come from Tamamo products, never from the client.
- **Rewards (if used):** credit players only from the server, with a stable `reference` per credit.
- **Badges (if used):** award custom badges only from the server (`tamamo.badges.award(key, { playerId })`),
  where the server saw the player earn it; never because the game client said so.
- **Testnet in development:** use `tm_test_*` keys; simulate outcomes with
  `POST /api/v1/test/payments/{id}/simulate`.
- **Telegram Mini Apps:** do not offer GRAM purchases for digital goods inside a Mini App (Telegram Stars only).
- **Missing configuration:** ask for it or leave a placeholder in `.env.example`; never fabricate keys, ids or wallets.
- Preserve the existing architecture; do not change unrelated game code.
