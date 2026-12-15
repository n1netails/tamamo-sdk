# AGENTS.md - Tamamo Payments demo

A reference integration. Keep it minimal and correct; it is copied by developers and by agents.

- Payments are created only in `src/server.js` with `TAMAMO_SECRET_KEY`; the browser receives only
  `{ id, clientSecret }` and the publishable key (`/config`). A test asserts no secret reaches `/config`.
- Items are granted only in `Store.applyEvent`, only for a verified `payment.confirmed`, idempotently.
- Run `npm test` after any change. Integration rules: https://tamamogram.com/docs/ai-integration.md
