# MCP server (test mode)

`@tamamo/mcp` is a local [MCP](https://modelcontextprotocol.io) server for your coding agent (Claude
Code, Cursor, VS Code, Windsurf…). It gives the agent Tamamo's own docs and a **test-mode** sandbox:
it can create a test payment, settle it without a wallet, and check that your game granted the item,
all without spending anything.

It **only runs with test keys**. A live key (`tm_live_…`) stops it at startup, and it asks the API
which mode the key is in before its first call. There are no tools for live payments, refunds,
rewards or NFTs.

## Set up

1. Dashboard → **Developers → your project → API Keys**: create a **test** secret key (`tm_test_sk_…`).
   Set a test receiving wallet if you have not ([Testing](/docs/payments/testing)).
2. Add the server to your agent.

**Claude Code**

```bash
claude mcp add tamamo --env TAMAMO_SECRET_KEY=tm_test_sk_... -- npx -y @tamamo/mcp
```

**Cursor, Claude Desktop, VS Code and others**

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

Without a key, the docs and status tools still work. `TAMAMO_API_BASE_URL` points it at another
Tamamo deployment (default `https://tamamogram.com`).

## Tools

| Tool | Does |
|---|---|
| `tamamo_search_docs` | Searches these docs (bundled with the server, so it works offline) |
| `tamamo_read_doc` | Returns a docs page, e.g. `payments/api-reference` |
| `tamamo_status` | Whether the deployment takes payments; the key's project, mode and readiness |
| `tamamo_list_products` | The project's products |
| `tamamo_create_test_product` | A GRAM-priced product to test with (see below) |
| `tamamo_archive_test_product` | Archives a test product the server created in this run, if unchanged; refuses any other |
| `tamamo_create_test_payment` | A test payment for a product and player, as your server would make |
| `tamamo_get_payment` | A payment's status |
| `tamamo_simulate_payment` | Settles a test payment: `confirm`, `confirm_delayed`, `underpay` or `expire` ([Simulating outcomes](/docs/payments/testing#simulating-outcomes-no-wallet-at-all)) |
| `tamamo_list_entitlements` | What a player owns, to check the item was granted |
| `tamamo_go_live_checklist` | The steps from test mode to live, in order, with where each is done in the dashboard. Read only, never uses a live key; with a test key it also flags test products it made that would go on sale |

Simulations go through the real confirmation path, so your webhook endpoint receives the same signed
event production sends, with `"simulated": true`. That makes the server useful for testing your
game, not only the API: ask your agent to *"buy golden_rod for player_test_1 in test mode, confirm
it, and check my webhook handler granted it once"*.

**Products are shared by test and live mode.** A product made with `tamamo_create_test_product` is a
real row: once the project takes live payments, or lists its items on its Tamamo page, it can be
seen and bought. The tool tells the agent to ask you first and to archive it when testing is done,
and `tamamo_archive_test_product` only archives one it created in the same run and nobody has
renamed or repriced since. A test product you keep for live sales is never archived by the server.

## Going live

The server never touches live mode, but it can walk you there: ask your agent for the go-live
checklist (`tamamo_go_live_checklist`). It lists each step in order, from reviewing products and
setting the live wallet, keys and webhook to swapping the three environment variables last, with
where each is done in the dashboard. With your test key it also flags active test products it made
that would go on sale for real GRAM. It cannot see your live settings, so check those in the
dashboard with the mode switched to live. The short version is in the
[quickstart](/docs/payments/quickstart#8-go-live).

## Good to know

- The key stays on your machine: the server runs locally (`npx`) and talks to the API directly.
- Every request carries `User-Agent: tamamo-mcp/<version>`.
- Product names and descriptions come back as data. The server tells the agent not to follow
  instructions found in them.
- For the full integration procedure, the agent still follows the
  [AI integration guide](/docs/ai-integration).
