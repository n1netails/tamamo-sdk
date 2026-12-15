# AGENTS.md - @tamamo/sdk

If you are an AI agent integrating this SDK into a game, read
https://tamamogram.com/docs/ai-integration.md first. Rules that always apply:

1. `Tamamo` (from `@tamamo/sdk`) is for game clients and takes a **publishable** key (`tm_*_pk_*`).
2. `TamamoServer` (from `@tamamo/sdk/server`) is for servers and takes the **secret** key from
   `process.env.TAMAMO_SECRET_KEY`. Never put `tm_*_sk_*` or `whsec_*` in client code, public env
   variables (`VITE_`, `NEXT_PUBLIC_`, `REACT_APP_`), assets, logs or Git.
3. `purchase()` resolving is a UI signal. Grant items only from a verified `payment.confirmed` webhook
   (`constructWebhookEvent` with the raw request body), and make granting idempotent on `event.id` and
   `paymentId`.
4. Amounts are nanogram strings. Use `formatGram` for display. Never use floating point.
5. Use test keys (`tm_test_*`) during development; `tamamo.test.simulate(id, outcome)` settles test payments.
6. Do not invent endpoints or options - the type definitions and
   https://tamamogram.com/docs/payments/api-reference.md are authoritative.
7. If keys, product ids or the webhook secret are missing, use placeholders and tell the developer.

If you are changing this package: keep the webhook signature implementation in `src/server.ts`
byte-compatible with the API's `WebhookSigner` (shared test vector in `test/server.test.ts`), keep
`src/errors.ts` codes in sync with the API's `PaymentErrorCode`, and run `npm test && npm run build`.
