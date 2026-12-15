# @tamamo/mcp

A local [MCP](https://modelcontextprotocol.io) server for building with **Tamamo Payments in test
mode**. Your coding agent (Claude Code, Cursor, VS Code, Windsurf…) gets Tamamo's own docs and a
test-mode sandbox: it can create a test payment, settle it without a wallet, and check that your game
granted the item, all without spending anything.

**It only runs with test keys.** A live key (`tm_live_…`) stops it at startup, and it asks the API
which mode the key is in before its first call. There are no tools for live payments, refunds,
rewards or NFTs.

## Set up

1. In the Tamamo dashboard: **Developers → your project → API Keys**, create a **test** secret key
   (`tm_test_sk_…`). Set a test receiving wallet if you have not (see
   [Testing](https://tamamogram.com/docs/payments/testing)).
2. Add the server to your agent.

**Claude Code**

```bash
claude mcp add tamamo --env TAMAMO_SECRET_KEY=tm_test_sk_... -- npx -y @tamamo/mcp
```

**Cursor, Claude Desktop, VS Code and others** (`mcpServers` JSON):

```json
{
  "mcpServers": {
    "tamamo": {
      "command": "npx",
      "args": ["-y", "@tamamo/mcp"],
      "env": { "TAMAMO_SECRET_KEY": "tm_test_sk_..." }
    }
  }
}
```

Without a key, the docs and status tools still work.

| Variable | Default | |
|---|---|---|
| `TAMAMO_SECRET_KEY` | none | A **test** secret key. Live keys are refused. |
| `TAMAMO_API_BASE_URL` | `https://tamamogram.com` | Another Tamamo deployment, e.g. your own. |

Node 20 or later. Behind an HTTPS proxy, set `NODE_USE_ENV_PROXY=1` (Node 22.21+, 24+) so Node's
`fetch` uses `HTTPS_PROXY`.

## Tools

| Tool | Does |
|---|---|
| `tamamo_search_docs` | Searches Tamamo's developer docs (bundled, so it works offline) |
| `tamamo_read_doc` | Returns a docs page, e.g. `payments/api-reference`; lists pages without one |
| `tamamo_status` | Whether the deployment takes payments; the key's project, mode and readiness |
| `tamamo_list_products` | The project's products |
| `tamamo_create_test_product` | A GRAM-priced product to test with (see the note below) |
| `tamamo_archive_test_product` | Archives a test product this server created in this run, if unchanged; refuses any other |
| `tamamo_create_test_payment` | A test payment for a product and player, as your server would make |
| `tamamo_get_payment` | A payment's status |
| `tamamo_simulate_payment` | Settles a test payment: `confirm`, `confirm_delayed`, `underpay` or `expire`. Your webhook endpoint receives the real signed event, with `"simulated": true` |
| `tamamo_list_entitlements` | What a player owns, to check the item was granted |
| `tamamo_go_live_checklist` | The steps from test mode to live, in order, with where each is done in the dashboard. Read only, never uses a live key; with a test key it also flags test products it made that would go on sale |

**Products are shared by test and live mode.** A product created here is a real row: once the
project takes live payments, or lists its items on its Tamamo page, it can be seen and bought. The
tool tells the agent to ask you first and to archive it when testing is done.
`tamamo_archive_test_product` only archives one it created in the same run and nobody has renamed
or repriced since, so a test product you keep for live sales is never archived by the server.

Every request carries `User-Agent: tamamo-mcp/<version>` and `X-Tamamo-Client: tamamo-mcp/<version>`.

## Try it

Ask your agent: *"Use the Tamamo tools to buy golden_rod for player_test_1 in test mode, confirm it,
and check my webhook handler granted it once."* It will create the payment, simulate `confirm`, and
list the player's entitlements.

## Develop

```bash
npm install && npm run build && npm test && npm run smoke
```

`npm run build` copies the developer docs (`docs/` at the repository root) into the package and compiles. `npm run smoke` starts
the built server over stdio, as an MCP client does, and checks that a live key is refused.

MIT licensed.
