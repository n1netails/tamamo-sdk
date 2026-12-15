# Tamamo Payments

Sell items in your game for **GRAM**, the native coin of TON, or for **your game's own token**.
Your server gets a reliable, signed notification when a player has paid. You do not need to know
anything about blockchains to use it.

```
Golden Fishing Rod
5 GRAM
[ Buy with GRAM ]
```

## What it does

1. You create **products** (your item ids, your prices in GRAM).
2. Your game asks Tamamo for a **payment** for a product.
3. The player's wallet (Tonkeeper, Telegram Wallet, MyTonWallet…) opens via **TON Connect** and they
   approve. Tamamo never sees their keys.
4. GRAM goes **straight to your wallet**. Tamamo never holds your money.
5. Tamamo **verifies the transfer on chain** - right amount, right wallet, right payment, not used
   before - and marks the payment `confirmed`.
6. Your server receives a signed **`payment.confirmed` webhook** and grants the item.

The game client shows progress; **your server, via the webhook, is the source of truth**.

## Why games use it

| Use | Example | Price |
|---|---|---|
| DLC | Expansion Pack | 10 GRAM |
| Cosmetic | Golden Fishing Rod | 5 GRAM |
| In-game currency | 1,000 Coins | 2 GRAM |
| Character | Shadow Knight | 25 GRAM |
| Game access | Premium Game Pass | 15 GRAM |

Prices are set in GRAM. Where the deployment enables it, you can also price in a national currency
such as `4.99 USD`, converted to GRAM when each payment is created. Players still pay GRAM. A
product can also have a second price in [your own token](/docs/payments/tokens).

## Start here

| I want to… | Read |
|---|---|
| Get a test purchase working in 10 minutes | [Quickstart](/docs/payments/quickstart) |
| Add it with Claude Code, Cursor, Codex, Gemini CLI… | [Use your AI agent](/docs/payments/ai-agent) |
| Let my coding agent test purchases with test keys | [MCP server](/docs/payments/mcp) |
| Use the JavaScript/TypeScript SDK | [JavaScript](/docs/payments/javascript) |
| Use React | [React](/docs/payments/react) |
| Use plain HTML/JS | [Vanilla JS](/docs/payments/vanilla-js) |
| Build the server side | [Backend](/docs/payments/backend) |
| Receive and verify webhooks | [Webhooks](/docs/payments/webhooks) |
| Sell for my game's own token as well as GRAM | [Payments in your token](/docs/payments/tokens) |
| Let players earn my token by playing | [Rewards](/docs/payments/rewards) |
| Sell items players can own and resell as NFTs | [NFTs](/docs/payments/nfts) |
| Understand what keeps it safe | [Security](/docs/payments/security) |
| Test without spending real GRAM | [Testing](/docs/payments/testing) |
| Fix a problem | [Troubleshooting](/docs/payments/troubleshooting) |
| See every endpoint and error code | [API reference](/docs/payments/api-reference) |
| Read a complete sample game | [`examples/tamamo-payments-demo`](https://github.com/n1netails/tamamo/tree/main/examples/tamamo-payments-demo) |

## Where it works

| Environment | GRAM payments | Notes |
|---|---|---|
| Web game (your own site) | ✅ Supported | The main use case. |
| External website / launcher | ✅ Supported | Same as a web game. |
| N1neTails Browser | ✅ Supported | Treated as a web context: it works wherever the player can open a TON Connect wallet. |
| The Tamamo player | ✅ Supported | A game with an active publishable key may open the player's wallet from inside Tamamo's player. See [Your game in the player](/docs/player). |
| **Telegram Mini App** | ❌ Not for digital goods | Telegram requires **Telegram Stars** for digital goods and services sold inside Mini Apps. The SDK refuses to start a purchase inside a Mini App, in GRAM or in your token (`TELEGRAM_STARS_REQUIRED`). Sell in Stars there, or link players to your web version. |

See [Security → Telegram](/docs/payments/security#telegram) for details.

## What is included

- **One-time payments** for digital game products, in GRAM.
- **National-currency prices** (USD, EUR and others), where the deployment enables them. The GRAM
  price follows the market and is fixed when each payment is created.
- **Your own token** as a second price on any product, where the deployment enables it. In live
  mode this is your project's own Tamamo token. See [Payments in your token](/docs/payments/tokens).
- **Rewards**: a pool of your token that players earn by playing, and that anyone can fund. See
  [Rewards](/docs/payments/rewards).
- **NFT items**, where the deployment enables them: a product can be minted to the buyer's wallet as
  a TON NFT, which they can keep or resell on Tamamogram while you earn a royalty. See
  [NFTs](/docs/payments/nfts).
- **A dashboard** for each project and across all your projects:
  - revenue and checkout conversion;
  - top products and recent payments;
  - webhook deliveries and an audit log.

  Token sales are reported in the token, never added to GRAM. Live token revenue can also show an
  estimate in GRAM at today's pool price, marked "≈".
- **A platform fee**, if the deployment charges one. It is split inside the player's one
  transaction and fixed when the payment is created. Tamamo never holds or forwards your money.

Not yet: USDT or other third-party tokens, subscriptions, refunds through Tamamo, card payments.

## Machine-readable docs

Every page is also plain Markdown: add `.md` to the URL (e.g. `/docs/payments/quickstart.md`).
The index for AI agents is [`/llms.txt`](/llms.txt) and the agent guide is
[`/docs/ai-integration.md`](/docs/ai-integration.md).
