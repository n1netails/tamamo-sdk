# Integrate Tamamo Payments with your AI coding agent

Copy the prompt below into **Claude Code, Cursor, Codex, Gemini CLI, GitHub Copilot, Windsurf** or
any other coding agent, from the root of your game's repository. It tells the agent where the
authoritative documentation is and which rules it must not break.

```text
You are integrating Tamamo Payments (one-time GRAM payments on TON) into this game.

Read these before changing any code:
- https://tamamogram.com/docs/ai-integration.md            (start here: the integration procedure and rules)
- https://tamamogram.com/docs/payments/api-reference.md   (authoritative endpoints, objects, error codes)
- https://tamamogram.com/docs/payments/webhooks.md        (signature verification and idempotency)
- https://tamamogram.com/docs/payments/security.md        (secrets, Telegram Mini App rules)
- https://tamamogram.com/llms.txt                         (index of every page)

Requirements:
1. Determine the game's framework, language and build tooling.
2. Determine whether it has a backend. If it does not, propose the smallest backend that fits
   (for example one serverless function for creating payments and one for the webhook) and ask before adding it.
3. Install the appropriate Tamamo SDK (@tamamo/sdk for JS/TS), or use the REST API directly for other stacks.
4. Create a Tamamo payment integration: products are referenced by externalProductId.
5. Never expose TAMAMO_SECRET_KEY or TAMAMO_WEBHOOK_SECRET to client code, game assets, or the repository.
   Only the publishable key (tm_..._pk_...) may be in client code.
6. Implement the purchase flow: the server creates the payment for the authenticated player; the client
   connects the wallet with TON Connect and approves the transaction Tamamo returns.
7. Implement server-side webhook verification (Tamamo-Signature, raw body, 5-minute tolerance).
8. Grant the purchased item only after a verified payment.confirmed webhook - never from client state.
9. Make payment processing idempotent: deduplicate on event id and make paymentId unique in grants.
10. Add loading, success, failure and cancellation states with player-friendly messages (error.playerMessage).
11. Use integer amounts as strings (nanograms for GRAM; base units for a payment in the project's token); never floating point. Use test keys (tm_test_...) and testnet.
12. Do not offer GRAM purchases inside a Telegram Mini App (Telegram requires Stars for digital goods there).
13. Add tests: webhook signature valid/invalid, duplicate webhook grants once, purchase UI states.
14. Do not modify unrelated game functionality. Preserve the existing architecture and code style.

If information is missing (keys, webhook secret, project id, product ids, prices, receiving wallet),
do not invent it: use placeholders in .env.example and tell me exactly what to configure and where.
Do not invent Tamamo API endpoints; use only what the API reference lists.

When done, report: files changed, environment variables to set, products to create in the Tamamo
dashboard, the webhook URL to register, and how to run a test purchase.
```

## What a good result looks like

- `.env.example` with `TAMAMO_PROJECT_ID=`, `TAMAMO_SECRET_KEY=`, `TAMAMO_WEBHOOK_SECRET=`,
  `TAMAMO_PUBLISHABLE_KEY=` (empty values), and the real `.env` git-ignored.
- A server route that creates payments for the signed-in player.
- A webhook route using the raw body, `constructWebhookEvent`, and an idempotent grant.
- A Buy button showing **Connect wallet → Confirm in wallet → Processing → Confirmed ✓ → Item delivered**.
- Tests for the webhook handler and the purchase states.
- A short list of what *you* still need to do: create keys, set the receiving wallet, create products,
  register the webhook URL.

## Keep the rules in your repository

Add Tamamo's integration rules to your project's `AGENTS.md` (or `CLAUDE.md`) so every future agent
session follows them: [`AGENTS.template.md`](/docs/payments/AGENTS.template.md).
